import { useEffect, useMemo, useState } from 'react'
import { ApplicationForm } from './ApplicationForm.tsx'
import { ApplicationList } from './ApplicationList.tsx'
import { ApplicationSort } from './ApplicationSort.tsx'
import { ArchivedToggle } from './ArchivedToggle.tsx'
import { Pagination } from './Pagination.tsx'
import {
  ApiError,
  createApplication,
  deleteApplication,
  deleteAttachment,
  getAttachmentText,
  getConfig,
  getOpenQuestions,
  listApplications,
  saveApplicationChanges,
  saveAttachmentText,
  setArchived,
  setAttachmentProfileSync,
  uploadAttachment,
} from '../lib/api.ts'
import { useApiAction } from '../lib/apiAction.ts'
import type { SaveOutcome } from '../lib/applicationEdits.ts'
import { paginate } from '../lib/paging.ts'
import { sortApplications } from '../lib/sorting.ts'
import type { Sort } from '../lib/sorting.ts'
import type {
  Application,
  ApplicationChanges,
  ApplicationInput,
  OpenQuestion,
} from '../types.ts'

type Change = (call: () => Promise<unknown>, message: string) => Promise<boolean>
type Run = ReturnType<typeof useApiAction>

function changeHandlers(change: Change) {
  return {
    handleAdd: (input: ApplicationInput) =>
      change(() => createApplication(input), 'Application added'),
    handleSetArchived: (id: number, archived: boolean) =>
      change(
        () => setArchived(id, archived),
        archived ? 'Application archived' : 'Application unarchived',
      ),
    handleUploadAttachment: (applicationId: number, file: File) =>
      change(() => uploadAttachment(applicationId, file), 'Attachment uploaded'),
    handleSetProfileSync: (attachmentId: number, pending: boolean) =>
      change(
        () => setAttachmentProfileSync(attachmentId, pending),
        pending ? 'Marked for profile sync' : 'Profile mark removed',
      ),
    handleRemoveAttachment: (attachmentId: number) =>
      change(() => deleteAttachment(attachmentId), 'Attachment removed'),
  }
}

// Reports back to the edit form. `saved` is set before the reload, so a failed
// reload doesn't leave the form on its old base. After a refusal, `latest` goes to
// the form alone: a new list could move the open row off the page, and its typed
// text with it.
function saveHandler(run: Run, reload: () => Promise<void>) {
  return async (id: number, changes: ApplicationChanges): Promise<SaveOutcome> => {
    const outcome: SaveOutcome = {}
    let refused = false
    await run(async () => {
      try {
        outcome.saved = await saveApplicationChanges(id, changes)
      } catch (error) {
        refused = error instanceof ApiError
        throw error
      }
      await reload()
    }, 'Application saved')
    if (refused) {
      await run(async () => {
        const applications = await listApplications()
        outcome.latest = applications.find((application) => application.id === id)
      })
    }
    return outcome
  }
}

// These report back to the editor: the text it opens with, and whether the
// save went through, so a failed save keeps the editor and its text open.
function attachmentTextHandlers(run: Run, reload: () => Promise<void>) {
  return {
    onLoadAttachmentText: async (id: number): Promise<string | null> => {
      let text: string | null = null
      await run(async () => {
        text = await getAttachmentText(id)
      })
      return text
    },
    onSaveAttachmentText: async (id: number, text: string): Promise<boolean> => {
      let saved = false
      await run(async () => {
        await saveAttachmentText(id, text)
        saved = true
        await reload()
      }, 'Attachment saved')
      return saved
    },
  }
}

interface LoadedQuestions {
  applicationId: number
  list: OpenQuestion[]
}

// Refetched on every reload (the applications dependency): an upload or edit
// can change which markers remain.
function useOpenQuestions(run: Run, expandedId: number | null, applications: Application[]) {
  const [loaded, setLoaded] = useState<LoadedQuestions | null>(null)

  useEffect(() => {
    if (expandedId === null) return
    void run(async () => {
      setLoaded({ applicationId: expandedId, list: await getOpenQuestions(expandedId) })
    })
  }, [run, expandedId, applications])

  return loaded?.applicationId === expandedId ? loaded.list : []
}

function useLoadedApplications(run: Run) {
  const [applications, setApplications] = useState<Application[]>([])
  const [pageSize, setPageSize] = useState<number | null>(null)

  async function reload() {
    setApplications(await listApplications())
  }

  async function load() {
    const [config, list] = await Promise.all([getConfig(), listApplications()])
    setPageSize(config.pageSize)
    setApplications(list)
  }

  useEffect(() => {
    void run(load)
  }, [run])

  return { applications, pageSize, reload }
}

function useApplications(onUnauthorized: () => void) {
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const run = useApiAction(onUnauthorized)
  const { applications, pageSize, reload } = useLoadedApplications(run)
  const questions = useOpenQuestions(run, expandedId, applications)

  // `done` is set before the reload, so a failed reload still counts as done.
  async function change(call: () => Promise<unknown>, message: string): Promise<boolean> {
    let done = false
    await run(async () => {
      await call()
      done = true
      await reload()
    }, message)
    return done
  }

  async function handleDelete(id: number) {
    await run(async () => {
      await deleteApplication(id)
      setExpandedId((current) => (current === id ? null : current))
      await reload()
    }, 'Application deleted')
  }

  return {
    applications,
    pageSize,
    expandedId,
    setExpandedId,
    handleDelete,
    handleUpdate: saveHandler(run, reload),
    ...changeHandlers(change),
    drafting: { questions, ...attachmentTextHandlers(run, reload) },
  }
}

function useListView(applications: Application[], pageSize: number | null) {
  const [sort, setSort] = useState<Sort>({ field: 'createdAt', direction: 'desc' })
  const [showArchived, setShowArchived] = useState(false)
  const [page, setPage] = useState(1)
  const archivedCount = useMemo(
    () => applications.filter((application) => application.archived).length,
    [applications],
  )
  const visibleApplications = useMemo(() => {
    const visible = showArchived
      ? applications
      : applications.filter((application) => !application.archived)
    return sortApplications(visible, sort)
  }, [applications, showArchived, sort])
  const { items, page: currentPage, pageCount } = useMemo(
    () => paginate(visibleApplications, page, pageSize),
    [visibleApplications, page, pageSize],
  )

  return {
    items,
    currentPage,
    pageCount,
    setPage,
    sort,
    showArchived,
    archivedCount,
    hiddenArchivedCount: showArchived ? 0 : archivedCount,
    changeSort: (next: Sort) => {
      setSort(next)
      setPage(1)
    },
    changeShowArchived: (next: boolean) => {
      setShowArchived(next)
      setPage(1)
    },
    resetPage: () => setPage(1),
  }
}

// Collapsed on every load; hidden rather than unmounted so a draft survives a close.
function AddPanel({ onAdd }: { onAdd: (input: ApplicationInput) => Promise<boolean> }) {
  const [open, setOpen] = useState(false)

  return (
    <section className="panel add-panel">
      <h2>
        <button
          type="button"
          className="add-toggle"
          aria-expanded={open}
          aria-controls="add-application-form"
          onClick={() => setOpen((current) => !current)}
        >
          Add an application
        </button>
      </h2>
      <div id="add-application-form" hidden={!open}>
        <ApplicationForm submitLabel="Add application" onSubmit={onAdd} />
      </div>
    </section>
  )
}

interface ApplicationsViewProps {
  onUnauthorized: () => void
}

export function ApplicationsView({ onUnauthorized }: ApplicationsViewProps) {
  const apps = useApplications(onUnauthorized)
  const list = useListView(apps.applications, apps.pageSize)

  async function handleAdd(input: ApplicationInput) {
    const added = await apps.handleAdd(input)
    list.resetPage()
    return added
  }

  function handleToggle(id: number) {
    apps.setExpandedId((current) => (current === id ? null : id))
  }

  return (
    <div className="layout">
      <AddPanel onAdd={handleAdd} />
      <div>
        <ApplicationSort sort={list.sort} onChange={list.changeSort} />
        <ApplicationList
          applications={list.items}
          expandedId={apps.expandedId}
          onToggle={handleToggle}
          onUpdate={apps.handleUpdate}
          onDelete={apps.handleDelete}
          onUploadAttachment={apps.handleUploadAttachment}
          onSetProfileSync={apps.handleSetProfileSync}
          onRemoveAttachment={apps.handleRemoveAttachment}
          onSetArchived={apps.handleSetArchived}
          drafting={apps.drafting}
          hiddenArchivedCount={list.hiddenArchivedCount}
        />
        <Pagination label="Application pages" unit="Page" page={list.currentPage}
          pageCount={list.pageCount} onChange={list.setPage} />
        <ArchivedToggle
          count={list.archivedCount}
          showArchived={list.showArchived}
          onChange={list.changeShowArchived}
        />
      </div>
    </div>
  )
}

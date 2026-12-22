import { useState } from 'react'
import type { FormEvent } from 'react'

// `onSubmit` says whether the add went through; the form clears only then.
export function useAddForm<T>(emptyInput: T, onSubmit: (input: T) => Promise<boolean>) {
  const [input, setInput] = useState(emptyInput)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const added = await onSubmit(input)
    if (added) setInput(emptyInput)
  }

  return { input, setInput, handleSubmit }
}

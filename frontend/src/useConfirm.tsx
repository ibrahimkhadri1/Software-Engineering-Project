import { useEffect, useRef, useState } from 'react'

interface Question {
  title: string
  action: string
  text?: string
  resolve: (ok: boolean) => void
}

export function useConfirm() {
  const ref = useRef<HTMLDialogElement>(null)
  const answer = useRef(false)
  const [question, setQuestion] = useState<Question>()

  useEffect(() => {
    if (question) ref.current?.showModal()
  }, [question])

  const close = (ok: boolean) => {
    answer.current = ok
    ref.current?.close()
  }

  const dialog = (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      onClose={() => {
        question?.resolve(answer.current)
        answer.current = false
        setQuestion(undefined)
      }}
      onClick={(e) => e.target === e.currentTarget && close(false)}
    >
      <div className="dialog-body">
        <h3 id="confirm-title">{question?.title}</h3>
        {question?.text && <p>{question.text}</p>}
        <div className="dialog-buttons">
          <button className="secondary" onClick={() => close(false)}>
            Cancel
          </button>
          <button onClick={() => close(true)}>{question?.action}</button>
        </div>
      </div>
    </dialog>
  )
  const confirm = (title: string, action: string, text?: string) =>
    new Promise<boolean>((resolve) => setQuestion({ title, action, text, resolve }))
  return [dialog, confirm] as const
}

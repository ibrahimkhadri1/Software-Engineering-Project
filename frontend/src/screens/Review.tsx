import { useEffect, useState } from 'react'
import { ArrowLeft, Check, LoaderCircle, Save, Undo2, X, type LucideIcon } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { apiFetch, jsonBody } from '../api/client'
import { useConfirm } from '../useConfirm'
import { pillClass, REVIEWABLE, statusLabel, type Result } from '../api/grading'

type Action = 'accept' | 'edit' | 'reject' | 'undo_reject' | 'manual'

function reviewNote(r: Result, changed: boolean, last?: Action): string {
  if (changed && r.final_score !== null && REVIEWABLE.has(r.status)) return 'Unsaved changes'
  if (last === 'undo_reject' && r.final_score !== null) return 'Reject undone, saved grade kept'
  if (r.status === 'PUBLISHED') return 'Change it in Canvas if needed'
  if (r.status === 'APPROVED' || r.status === 'PUBLISHING') return ''
  if (r.status === 'PUBLISH_ERROR_MANUAL_REVIEW') return 'Retry from the dashboard'
  if (r.status === 'REJECTED') return 'Enter a manual grade to publish'
  if (r.final_score !== null) return 'Review saved'
  return ''
}

export default function Review() {
  const { resultId } = useParams()
  const [result, setResult] = useState<Result>()
  const [points, setPoints] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState<Action>()
  const [lastAction, setLastAction] = useState<Action>()
  const [saved, setSaved] = useState({ points: {} as Record<string, string>, feedback: '' })
  const [dialog, confirm] = useConfirm()

  function show(r: Result) {
    const suggestion = r.review_action === 'rejected' ? null : r
    setResult(r)
    const ai = new Map(suggestion?.ai_output?.criteria.map((c) => [c.criterion_id, c.awarded_points]))
    const shown = {
      points: Object.fromEntries(
        r.criteria.map((c) => [c.criterion_id, String(r.final_criteria?.[c.criterion_id] ?? ai.get(c.criterion_id) ?? '')]),
      ),
      feedback: r.final_feedback ?? suggestion?.suggested_feedback ?? '',
    }
    setPoints(shown.points)
    setFeedback(shown.feedback)
    setSaved(shown)
  }

  useEffect(() => {
    apiFetch<Result>(`/api/grading/results/${resultId}`).then(show, (e: Error) => setError(e.message))
  }, [resultId])

  if (!result) return error ? <p role="alert">{error}</p> : <ReviewSkeleton />
  const { criteria, max_score: max } = result
  const ai = new Map(result.ai_output?.criteria.map((c) => [c.criterion_id, c]))
  const scored = criteria.some((c) => points[c.criterion_id].trim())
  const total = Math.round(criteria.reduce((sum, c) => sum + Number(points[c.criterion_id]), 0) * 100) / 100
  const changed = feedback !== saved.feedback || criteria.some((c) => points[c.criterion_id] !== saved.points[c.criterion_id])
  const upToDate = result.final_score !== null && !changed
  const edited =
    feedback !== result.suggested_feedback ||
    criteria.some((c) => Number(points[c.criterion_id]) !== ai.get(c.criterion_id)?.awarded_points)

  async function save(action: Action) {
    if (action === 'accept' && edited && !(await confirm('Replace your edits with the AI suggestion?', 'Replace'))) return
    const graded = action === 'edit' || action === 'manual'
    if (graded) {
      const bad = criteria.find((c) => {
        const n = Number(points[c.criterion_id])
        return !points[c.criterion_id].trim() || !(n >= 0 && n <= c.max_points)
      })
      if (bad) return setError(`${bad.title} must be between 0 and ${bad.max_points}.`)
    }
    setSaving(action)
    setError(undefined)
    try {
      const body = graded ? { action, criterion_scores: points, feedback } : { action }
      show(await apiFetch<Result>(`/api/grading/results/${resultId}/review`, jsonBody('PATCH', body)))
      setLastAction(action)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(undefined)
    }
  }

  const editable = REVIEWABLE.has(result.status) && !saving
  const icon = (action: Action, Icon: LucideIcon) =>
    saving === action ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <Icon size={16} aria-hidden="true" />
  const rejected = result.review_action === 'rejected'
  const canAccept = result.suggested_score !== null && !rejected
  return (
    <>
      <div className="review-header">
        <Link to={`/batches/${result.batch_id}`} className="button secondary small back">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to dashboard
        </Link>
        <h2>{result.student_name}</h2>
        <span className={pillClass(result)}>{statusLabel(result)}</span>
      </div>

      {result.suggested_score === null && (result.status === 'PUBLISHED' || result.final_score === null) && (
        <p role={result.error ? 'alert' : undefined} className={result.error ? 'notice error page-error' : 'notice page-error'}>
          {result.error && `${result.error}. `}
          {result.status === 'PUBLISHED'
            ? 'Scores and feedback are removed once a grade is published.'
            : result.status === 'AI_ERROR_MANUAL_REVIEW'
              ? 'No AI suggestion. Nothing was published. Grade this submission manually.'
              : 'No AI suggestion yet.'}
        </p>
      )}
      {result.claimed_elsewhere && (
        <p className="notice page-error">Already published or pending in another grading run, so it cannot be published here.</p>
      )}
      {result.status === 'PUBLISH_ERROR_MANUAL_REVIEW' && result.error && (
        <p role="alert" className="notice error page-error">
          {result.error}.
        </p>
      )}

      {(result.ai_output?.manual_review_required || !!result.ai_output?.warnings.length) && (
        <div role="alert" className="notice warn page-error">
          {result.ai_output.manual_review_required && <p>The AI could not evaluate part of this submission reliably. Check it closely.</p>}
          {!!result.ai_output.warnings.length && (
            <ul className="warnings">
              {result.ai_output.warnings.map((warning, i) => (
                <li key={i}>{warning}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <section className={result.submission_text === null ? 'card dimmed' : 'card'}>
        <div className="card-header">
          <h3>Submission</h3>
          <span className="muted">Attempt {result.attempt}</span>
        </div>
        <pre className="submission card-body">{result.submission_text ?? 'No submission text is available.'}</pre>
      </section>

      <section className="card">
        <div className="card-header">
          <h3>Rubric</h3>
          {result.suggested_score !== null && (
            <span className="ai-total">
              AI total: {result.suggested_score} / {max}
            </span>
          )}
        </div>
        {criteria.map((c) => {
          const suggestion = ai.get(c.criterion_id)
          return (
            <div className="criterion" key={c.criterion_id}>
              <div className="criterion-head">
                <div>
                  <h4>{c.title}</h4>
                  {c.description && <p className="muted">{c.description}</p>}
                </div>
                <label className="points">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Final score for ${c.title}`}
                    value={points[c.criterion_id]}
                    disabled={!editable}
                    onChange={(e) => setPoints({ ...points, [c.criterion_id]: e.target.value })}
                  />
                  <span>/ {c.max_points}</span>
                </label>
              </div>
              {suggestion && (
                <dl className="ai-note">
                  <dt>AI score</dt>
                  <dd>
                    {suggestion.awarded_points} / {c.max_points}
                  </dd>
                  <dt>Reason</dt>
                  <dd>{suggestion.rationale}</dd>
                  <dt>Feedback</dt>
                  <dd>{suggestion.feedback}</dd>
                </dl>
              )}
            </div>
          )
        })}
      </section>

      <section className="card card-body">
        <label>
          Overall feedback for the student (optional)
          <textarea rows={5} value={feedback} disabled={!editable} onChange={(e) => setFeedback(e.target.value)} />
        </label>
      </section>

      <div className="card decision-bar">
        <p className="total">
          Final score: {scored ? total : '—'} / {max}
          {error ? (
            <span role="alert">{error}</span>
          ) : (
            <span className="muted" role="status">
              {reviewNote(result, changed, lastAction)}
            </span>
          )}
        </p>
        <div className="buttons">
          {canAccept ? (
            <>
              <button className={edited ? undefined : 'secondary'} disabled={!editable || upToDate} onClick={() => save('edit')}>
                {icon('edit', Save)}
                Save edits
              </button>
              <button className="danger" disabled={!editable} onClick={() => save('reject')}>
                {icon('reject', X)}
                Reject suggestion
              </button>
              <button
                className={edited ? 'secondary' : undefined}
                disabled={!editable || (result.review_action === 'accepted' && !changed)}
                onClick={() => save('accept')}
              >
                {icon('accept', Check)}
                Accept AI suggestion
              </button>
            </>
          ) : (
            <>
              {rejected && (
                <button className="secondary" disabled={!editable} onClick={() => save('undo_reject')}>
                  {icon('undo_reject', Undo2)}
                  Undo reject
                </button>
              )}
              <button disabled={!editable || upToDate} onClick={() => save('manual')}>
                {icon('manual', Save)}
                Save manual grade
              </button>
            </>
          )}
        </div>
      </div>

      <p className="footnote">Grades reach Canvas only after you approve and publish them from the dashboard.</p>
      {dialog}
    </>
  )
}

function ReviewSkeleton() {
  const line = (width: number | string) => (
    <p>
      <span className="skeleton" style={{ width }} />
    </p>
  )
  return (
    <div aria-busy="true" aria-label="Loading submission">
      <div className="review-header">
        <span className="button secondary small back" aria-hidden="true">
          <ArrowLeft size={16} />
          Back to dashboard
        </span>
        <h2>
          <span className="skeleton" style={{ width: 180 }} />
        </h2>
      </div>
      <section className="card">
        <div className="card-header">
          <h3>Submission</h3>
        </div>
        <div className="submission card-body">
          {line('70%')}
          {line('55%')}
          {line('62%')}
        </div>
      </section>
      <section className="card">
        <div className="card-header">
          <h3>Rubric</h3>
        </div>
        {[1, 2].map((n) => (
          <div key={n} className="criterion">
            {line(120)}
            {line('60%')}
          </div>
        ))}
      </section>
    </div>
  )
}

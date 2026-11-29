import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { apiFetch, jsonBody } from '../api/client'
import { REVIEWABLE, STATUS_LABEL, type Result } from '../api/grading'

type Action = 'accept' | 'edit' | 'reject' | 'undo_reject' | 'manual'

function reviewNote(r: Result): string {
  if (r.status === 'PUBLISHED') return 'Published to Canvas. To change this grade, edit it in Canvas.'
  if (r.status === 'APPROVED' || r.status === 'PUBLISHING') return 'Approved. Ready to publish.'
  if (r.status === 'PUBLISH_ERROR_MANUAL_REVIEW') return 'Publish failed. Check Canvas, then retry from the dashboard.'
  if (r.status === 'REJECTED') return 'Suggestion rejected. It will not be published unless you enter a manual grade.'
  if (r.final_score !== null) return 'Review saved. This grade has not been published to Canvas.'
  return 'Not reviewed yet.'
}

export default function Review() {
  const { resultId } = useParams()
  const [result, setResult] = useState<Result>()
  const [points, setPoints] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  function show(r: Result) {
    const suggestion = r.review_action === 'rejected' ? null : r
    setResult(r)
    const ai = new Map(suggestion?.ai_output?.criteria.map((c) => [c.criterion_id, c.awarded_points]))
    setPoints(
      Object.fromEntries(
        r.criteria.map((c) => [c.criterion_id, String(r.final_criteria?.[c.criterion_id] ?? ai.get(c.criterion_id) ?? '')]),
      ),
    )
    setFeedback(r.final_feedback ?? suggestion?.suggested_feedback ?? '')
  }

  useEffect(() => {
    apiFetch<Result>(`/api/grading/results/${resultId}`).then(show, (e: Error) => setError(e.message))
  }, [resultId])

  if (!result) return error ? <p role="alert">{error}</p> : <p>Loading...</p>
  const { criteria, max_score: max } = result
  const ai = new Map(result.ai_output?.criteria.map((c) => [c.criterion_id, c]))
  const scored = criteria.some((c) => points[c.criterion_id].trim())
  const total = Math.round(criteria.reduce((sum, c) => sum + Number(points[c.criterion_id]), 0) * 100) / 100

  async function save(action: Action) {
    const edited =
      feedback !== result!.suggested_feedback ||
      criteria.some((c) => Number(points[c.criterion_id]) !== ai.get(c.criterion_id)?.awarded_points)
    if (action === 'accept' && edited && !confirm('Replace your edited scores and feedback with the AI suggestion?')) return
    const graded = action === 'edit' || action === 'manual'
    if (graded) {
      const bad = criteria.find((c) => {
        const n = Number(points[c.criterion_id])
        return !points[c.criterion_id].trim() || !(n >= 0 && n <= c.max_points)
      })
      if (bad) return setError(`${bad.title} must be between 0 and ${bad.max_points}.`)
    }
    setSaving(true)
    setError(undefined)
    try {
      const body = graded ? { action, criterion_scores: points, feedback } : { action }
      show(await apiFetch<Result>(`/api/grading/results/${resultId}/review`, jsonBody('PATCH', body)))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const editable = REVIEWABLE.has(result.status) && !saving
  const rejected = result.review_action === 'rejected'
  const canAccept = result.suggested_score !== null && !rejected
  
  return (
    <div className="review-page">
      <Link
        to={`/batches/${result.batch_id}`}
        className="review-back"
      >
        ← Back to dashboard
      </Link>

      <header className="review-hero">
        <span className="review-eyebrow">
          AI-ASSISTED GRADING
        </span>

        <div className="review-hero-row">
          <div>
            <h2>Submission Review</h2>
            <p>{result.student_name}</p>
            <span className="review-meta">
              Attempt {result.attempt} · {result.file_type || 'No file'}
            </span>
          </div>

          <span className="review-status">
            {STATUS_LABEL[result.status]}
          </span>
        </div>
      </header>

      {result.error && (
        <div className="review-alert" role="alert">
          {result.error}
        </div>
      )}

      <div className="review-overview">
        <section className="review-panel ai-panel">
          <div className="review-panel-title">
            <span>✦ AI Recommendation</span>
          </div>

          <div className="review-large-score">
            {result.suggested_score ?? '—'}
            <span> / {max}</span>
          </div>

          <p className="review-muted">
            AI-generated suggested score
          </p>

          <div className="review-panel-note">
            {result.suggested_score === null
              ? result.status === 'PUBLISHED'
                ? 'Scores and feedback were removed after publication.'
                : 'No AI suggestion is available. Manual grading is required.'
              : result.suggested_feedback || 'No AI feedback provided.'}
          </div>
        </section>

        <section className="review-panel instructor-panel">
          <div className="review-panel-title">
            <span>◉ Instructor Decision</span>
          </div>

          <div className="review-large-score">
            {scored ? total : '—'}
            <span> / {max}</span>
          </div>

          <p className="review-muted">
            Current final grade
          </p>

          <div className="review-panel-note">
            Edit individual rubric scores below to adjust
            the final grade.
          </div>
        </section>
      </div>

      <section className="review-panel">
        <div className="review-section-header">
          <h3>Student Submission</h3>
          <span className="review-section-tag">
            Submitted work
          </span>
        </div>

        <pre className="submission review-submission">
          {result.submission_text ??
            'No submission text is available.'}
        </pre>
      </section>

      <section className="review-panel">
        <div className="review-section-header">
          <div>
            <h3>Rubric Evaluation</h3>
            <p className="review-muted">
              Compare AI recommendations with your final scores.
            </p>
          </div>

          <span className="review-section-tag">
            {criteria.length} criteria
          </span>
        </div>

        {result.ai_output?.manual_review_required && (
          <div className="review-alert" role="alert">
            The AI could not evaluate part of this submission
            reliably. Review it carefully.
          </div>
        )}

        {!!result.ai_output?.warnings.length && (
          <div className="review-alert">
            {result.ai_output.warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
        )}

        <div className="review-table-wrapper">
          <table className="review-table">
            <thead>
              <tr>
                <th>Criterion</th>
                <th>Max</th>
                <th>AI Score</th>
                <th>AI Rationale</th>
                <th>Feedback</th>
                <th>Final Score</th>
              </tr>
            </thead>

            <tbody>
              {criteria.map((c) => (
                <tr key={c.criterion_id}>
                  <td>
                    <strong>{c.title}</strong>
                    {c.description && (
                      <small>{c.description}</small>
                    )}
                  </td>

                  <td>{c.max_points}</td>

                  <td>
                    <span className="review-ai-score">
                      {ai.get(c.criterion_id)?.awarded_points ?? '—'}
                    </span>
                  </td>

                  <td>
                    {ai.get(c.criterion_id)?.rationale || '—'}
                  </td>

                  <td>
                    {ai.get(c.criterion_id)?.feedback || '—'}
                  </td>

                  <td>
                    <input
                      className="review-score-input"
                      type="number"
                      aria-label={`Final score for ${c.title}`}
                      min={0}
                      max={c.max_points}
                      step="any"
                      value={points[c.criterion_id] ?? ''}
                      disabled={!editable}
                      onChange={(e) =>
                        setPoints({
                          ...points,
                          [c.criterion_id]: e.target.value
                        })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="review-panel">
        <div className="review-section-header">
          <h3>Final Grade & Feedback</h3>
          <span className="review-total">
            {scored ? total : '—'} / {max}
          </span>
        </div>

        <label className="review-feedback-label">
          Feedback for the student (optional)
          <textarea
            rows={5}
            value={feedback}
            disabled={!editable}
            placeholder="Enter feedback for the student..."
            onChange={(e) => setFeedback(e.target.value)}
          />
        </label>

        {error && (
          <div className="review-alert" role="alert">
            {error}
          </div>
        )}

        <div className="review-action-bar">
          {canAccept ? (
            <>
              <button
                className="review-primary-button"
                disabled={!editable}
                onClick={() => save('edit')}
              >
                {saving ? 'Saving...' : 'Save Edits'}
              </button>

              <button
                className="review-secondary-button"
                disabled={!editable}
                onClick={() => save('accept')}
              >
                Accept AI Suggestion
              </button>

              <button
                className="review-danger-button"
                disabled={!editable}
                onClick={() => save('reject')}
              >
                Reject Suggestion
              </button>
            </>
          ) : (
            <>
              <button
                className="review-primary-button"
                disabled={!editable}
                onClick={() => save('manual')}
              >
                {saving ? 'Saving...' : 'Save Manual Grade'}
              </button>

              {rejected && (
                <button
                  className="review-secondary-button"
                  disabled={!editable}
                  onClick={() => save('undo_reject')}
                >
                  Undo Reject
                </button>
              )}
            </>
          )}
        </div>

        <div className="review-save-status" role="status">
          {reviewNote(result)}
        </div>

        <div className="review-safety-note">
          Grades are sent to Canvas only after they are
          approved and published from the dashboard.
        </div>
      </section>
    </div>
  )
}

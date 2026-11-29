
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { apiFetch, jsonBody } from '../api/client'
import {
  REVIEWABLE,
  STATUS_LABEL,
  type Batch,
  type ResultRow,
  type Status
} from '../api/grading'

interface Outcome {
  result_id: string
  ok: boolean
  message?: string
}

const ACTIVE = new Set<Status>([
  'READY_FOR_GRADING',
  'BEING_GRADED',
  'PUBLISHING'
])

const publishable = (r: ResultRow) =>
  r.status === 'AWAITING_REVIEW' &&
  r.final_score !== null &&
  !r.claimed_elsewhere

export default function Dashboard() {
  const { batchId } = useParams()
  const [batch, setBatch] = useState<Batch>()
  const [error, setError] = useState<string>()
  const [selected, setSelected] = useState(new Set<string>())
  const [outcomes, setOutcomes] = useState<Outcome[]>()
  const [publishing, setPublishing] = useState(false)

  const load = useCallback(
    () =>
      apiFetch<Batch>(`/api/grading/batches/${batchId}`).then(
        (b) => {
          setBatch(b)
          setError(undefined)
        },
        (e: Error) => setError(e.message)
      ),
    [batchId]
  )

  const active =
    batch?.results.some((r) => ACTIVE.has(r.status)) ?? true

  useEffect(() => {
    load()
    if (!active) return

    const timer = setInterval(load, 3000)
    return () => clearInterval(timer)
  }, [load, active])

  async function publish(ids: string[], question: string) {
    if (!confirm(question)) return

    setPublishing(true)

    try {
      const body = jsonBody('POST', { result_ids: ids })

      setOutcomes(
        (
          await apiFetch<{ outcomes: Outcome[] }>(
            `/api/grading/batches/${batchId}/approve-and-publish`,
            body
          )
        ).outcomes
      )

      setSelected(
        new Set([...selected].filter((id) => !ids.includes(id)))
      )

      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPublishing(false)
    }
  }

  function toggle(id: string) {
    const next = new Set(selected)
    if (!next.delete(id)) next.add(id)
    setSelected(next)
  }

  if (!batch) {
    return error ? (
      <div className="dashboard-card">
        <p role="alert">{error}</p>
        <button onClick={load}>Try again</button>
      </div>
    ) : (
      <div className="dashboard-loading">
        Loading grading dashboard...
      </div>
    )
  }

  const name = (id: string) =>
    batch.results.find((r) => r.id === id)?.student_name ?? id

  
  const stats = [
    {
      label: 'Total Submissions',
      value: batch.counts.total,
      icon: '📄',
      color: 'blue'
    },
    {
      label: 'Pending AI',
      value: batch.counts.pending_ai,
      icon: '⏳',
      color: 'purple'
    },
    {
      label: 'Ready for Review',
      value: batch.counts.ready_for_review,
      icon: '📋',
      color: 'orange'
    },
    {
      label: 'Approved',
      value: batch.counts.approved,
      icon: '✓',
      color: 'green'
    },
    {
      label: 'Failed',
      value: batch.counts.failed,
      icon: '!',
      color: 'red'
    }
  ]

  const reviewPercentage = batch.counts.total > 0
    ? Math.round(
        (batch.counts.ready_for_review / batch.counts.total) * 100
      )
    : 0

  const available = batch.results.filter(publishable)

  const selectedAvailable = available.filter((r) =>
    selected.has(r.id)
  )

  const allSelected =
    available.length > 0 &&
    selectedAvailable.length === available.length

  function toggleAll() {
    const next = new Set(selected)

    if (allSelected) {
      available.forEach((r) => next.delete(r.id))
    } else {
      available.forEach((r) => next.add(r.id))
    }

    setSelected(next)
  }

  return (
    <div className="dashboard-page">

      <div className="dashboard-heading">
        <div>
          <Link to="/" className="dashboard-back">
            ← New grading run
          </Link>

          <h2>{batch.assignment_name}</h2>

          <p>
            Monitor grading progress, review submissions,
            and publish approved grades.
          </p>
        </div>

        <span className="dashboard-badge">
          Grading Dashboard
        </span>
      </div>

      
      <section className="dashboard-stats">
        {stats.map((stat) => (
          <div
            className={`stat-card stat-${stat.color}`}
            key={stat.label}
          >
            <div className="stat-top">
              <span className="stat-label">{stat.label}</span>
              <span className="stat-icon" aria-hidden="true">
                {stat.icon}
              </span>
            </div>
            <strong className="stat-value">{stat.value}</strong>
          </div>
        ))}
      </section>

      <section className="grading-progress">
        <div className="progress-header">
          <div>
            <h3>Grading Progress</h3>
            <p>Submissions ready for instructor review</p>
          </div>
          <strong>{reviewPercentage}%</strong>
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-label="Submissions ready for review"
          aria-valuenow={reviewPercentage}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="progress-fill"
            style={{ width: `${reviewPercentage}%` }}
          />
        </div>

        <p className="progress-description">
          {batch.counts.ready_for_review} of {batch.counts.total}
          {' '}submissions are ready for review.
        </p>
      </section>


      {active && (
        <div className="dashboard-notice" role="status">
          Grading is in progress. Results automatically
          refresh every 3 seconds.
        </div>
      )}

      {error && <p role="alert">{error}</p>}

      <section className="dashboard-card">
        <div className="dashboard-section-heading">
          <div>
            <h3>Student Submissions</h3>
            <p>
              Review AI-generated grades and manage submissions.
            </p>
          </div>

          <span className="submission-count">
            {batch.counts.total} submissions
          </span>
        </div>

        <div className="dashboard-table-wrapper">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all eligible submissions"
                    checked={allSelected}
                    disabled={available.length === 0}
                    onChange={toggleAll}
                  />
                </th>
                <th>Student</th>
                <th>File Type</th>
                <th>AI Score</th>
                <th>Final Score</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {batch.results.map((r) => (
                <tr key={r.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.student_name}`}
                      checked={selected.has(r.id)}
                      disabled={!publishable(r)}
                      onChange={() => toggle(r.id)}
                    />
                  </td>

                
<td>
  <div className="student-info">
    <div className="student-avatar" aria-hidden="true">
      {r.student_name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((name) => name.charAt(0))
        .join('')
        .toUpperCase()}
    </div>

    <span className="student-name">
      {r.student_name}
    </span>
  </div>
</td>


                  <td>
                    {r.file_type || '—'}
                  </td>

                  <td>
                    {r.suggested_score ?? '—'}
                  </td>

                  <td>
                    {r.final_score ?? '—'}
                  </td>

                  <td>
                    <span
                      className={
                        r.status.includes('ERROR') ||
                        r.status.includes('FAILED')
                          ? 'status-pill status-error'
                          : r.status === 'AWAITING_REVIEW'
                            ? 'status-pill status-review'
                            : 'status-pill'
                      }
                    >
                      {STATUS_LABEL[r.status]}
                    </span>

                    {r.error && (
                      <small className="dashboard-error">
                        {r.error}
                      </small>
                    )}

                    {r.claimed_elsewhere && (
                      <small>
                        Already sent to Canvas, or waiting
                        for a Canvas check in another grading run.
                      </small>
                    )}
                  </td>

                  <td className="dashboard-actions">
                    <Link
                      to={`/results/${r.id}`}
                      className="review-link"
                    >
                      {r.status === 'AI_ERROR_MANUAL_REVIEW'
                        ? 'Grade manually'
                        : REVIEWABLE.has(r.status)
                          ? 'Review'
                          : 'Details'}
                    </Link>

                    {r.status === 'PUBLISH_ERROR_MANUAL_REVIEW' && (
                      <button
                        className="retry-button"
                        disabled={publishing}
                        onClick={() =>
                          publish(
                            [r.id],
                            `Check Canvas first. If ${r.student_name}'s grade is not there, send it again?`
                          )
                        }
                      >
                        Retry publish
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {batch.results.length === 0 && (
          <div className="dashboard-empty">
            No submissions available for this grading run.
          </div>
        )}

        <div className="dashboard-footer">
          <p>
            {selectedAvailable.length} eligible submissions selected
          </p>

          <button
            disabled={
              publishing || selectedAvailable.length === 0
            }
            onClick={() =>
              publish(
                selectedAvailable.map((r) => r.id),
                `Publish ${selectedAvailable.length} grade(s) to Canvas? A published grade cannot be published again.`
              )
            }
          >
            {publishing
              ? 'Publishing...'
              : `Approve and Publish (${selectedAvailable.length})`}
          </button>
        </div>
      </section>

      {outcomes && (
        <section
          className="dashboard-card"
          role="status"
        >
          <h3>Publishing Results</h3>

          <p>
            {outcomes.length} selected,{' '}
            {outcomes.filter((o) => o.ok).length} publishing.
            Their final status appears in the table.
          </p>

          <ul>
            {outcomes
              .filter((o) => !o.ok)
              .map((o) => (
                <li key={o.result_id}>
                  {name(o.result_id)}: {o.message}
                </li>
              ))}
          </ul>
        </section>
      )}

      <div className="dashboard-retention">
        <strong>Data Retention</strong>
        <p>
          Data is deleted 48 hours after upload.
          Scores and feedback are removed once a grade
          is published. This batch is deleted by{' '}
          {new Date(batch.expires_at).toLocaleString()}.
        </p>
      </div>

    </div>
  )
}

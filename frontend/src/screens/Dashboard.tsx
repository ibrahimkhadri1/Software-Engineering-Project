import { useCallback, useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, ChevronRight, ClipboardCheck, FileText, Hourglass, LoaderCircle } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { apiFetch, jsonBody } from '../api/client'
import { useConfirm } from '../useConfirm'
import { pillClass, statusLabel, type Batch, type ResultRow, type Status } from '../api/grading'

interface Outcome {
  result_id: string
  ok: boolean
  message?: string
}

const ACTIVE = new Set<Status>(['READY_FOR_GRADING', 'BEING_GRADED', 'PUBLISHING'])
const SENT = new Set<Status>(['APPROVED', 'PUBLISHING', 'PUBLISHED'])

const publishable = (r: ResultRow) => r.status === 'AWAITING_REVIEW' && r.final_score !== null && !r.claimed_elsewhere

const STATS = [
  { key: 'total', label: 'Submissions', Icon: FileText, tone: 'accent' },
  { key: 'pending_ai', label: 'Waiting for AI', Icon: Hourglass, tone: 'neutral' },
  { key: 'ready_for_review', label: 'Ready for review', Icon: ClipboardCheck, tone: 'warn' },
  { key: 'approved', label: 'Approved', Icon: CircleCheck, tone: 'ok' },
  { key: 'failed', label: 'Needs attention', Icon: CircleAlert, tone: 'danger' },
] as const

const COLUMNS = ['Student', 'File', 'AI score', 'Final score', 'Status']
const columnClass = (i: number) => (i === 0 ? 'student-col' : i === 4 ? 'status' : 'mid')

const FILE_LABEL: Record<string, string> = { online_text: 'Text entry', '': '—' }

export default function Dashboard() {
  const { batchId } = useParams()
  const navigate = useNavigate()
  const [batch, setBatch] = useState<Batch>()
  const [error, setError] = useState<string>()
  // Kept apart from error, which every poll clears.
  const [publishError, setPublishError] = useState<string>()
  const [selected, setSelected] = useState(new Set<string>())
  const [publishing, setPublishing] = useState(false)
  const [dialog, confirm] = useConfirm()

  const load = useCallback(
    () =>
      apiFetch<Batch>(`/api/grading/batches/${batchId}`).then(
        (b) => {
          setBatch(b)
          setError(undefined)
        },
        (e: Error) => setError(e.message),
      ),
    [batchId],
  )
  const active = batch?.results.some((r) => ACTIVE.has(r.status)) ?? true
  useEffect(() => {
    load()
    if (!active) return
    const timer = setInterval(load, 3000)
    return () => clearInterval(timer)
  }, [load, active])

  async function publish(ids: string[], ask: Promise<boolean>) {
    if (!(await ask)) return
    setPublishing(true)
    setPublishError(undefined)
    try {
      const body = jsonBody('POST', { result_ids: ids })
      const { outcomes } = await apiFetch<{ outcomes: Outcome[] }>(`/api/grading/batches/${batchId}/approve-and-publish`, body)
      const name = (id: string) => batch?.results.find((r) => r.id === id)?.student_name ?? id
      const failed = outcomes.filter((o) => !o.ok).map((o) => `${name(o.result_id)}: ${o.message}`)
      if (failed.length) setPublishError(failed.join(' '))
      setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))))
      await load()
    } catch (e) {
      setPublishError((e as Error).message)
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
      <div className="card card-body">
        <p role="alert">{error}</p>
        <button className="secondary" onClick={load}>
          Try again
        </button>
      </div>
    ) : (
      <DashboardSkeleton />
    )
  }

  const { counts } = batch
  const graded = counts.total - counts.pending_ai
  const gradedPercent = counts.total > 0 ? Math.round((graded / counts.total) * 100) : 0
  const expires = new Date(batch.expires_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
  const available = batch.results.filter(publishable)
  const selectedAvailable = available.filter((r) => selected.has(r.id))
  const allSelected = available.length > 0 && selectedAvailable.length === available.length

  function toggleAll() {
    const next = new Set(selected)
    for (const r of available) {
      if (allSelected) next.delete(r.id)
      else next.add(r.id)
    }
    setSelected(next)
  }

  return (
    <>
      <div className="page-header">
        <h2>{batch.assignment_name}</h2>
        <button
          className="secondary"
          onClick={async () => (await confirm('Grade another assignment?', 'Continue')) && navigate('/')}
        >
          Grade another assignment
        </button>
      </div>
      {dialog}

      <Stats counts={counts} />

      {counts.pending_ai > 0 && (
        <section className="card card-body progress" role="status">
          <div className="progress-label">
            <span>AI grading in progress</span>
            <span className="muted">
              {graded} of {counts.total} graded
            </span>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-label="AI grading progress"
            aria-valuenow={gradedPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="progress-fill" style={{ width: `${gradedPercent}%` }} />
          </div>
        </section>
      )}

      {[error, publishError].map(
        (message) =>
          message && (
            <p key={message} role="alert" className="notice error page-error">
              {message}
            </p>
          ),
      )}

      <section className="card">
        <div className="card-header">
          <h3>Students</h3>
          <span className="muted">Select reviewed grades to publish</span>
        </div>
        <div className="card-scroll">
          <table className="results">
            <thead>
              <tr>
                <th className="check">
                  <input
                    type="checkbox"
                    aria-label="Select all publishable grades"
                    checked={allSelected}
                    disabled={available.length === 0}
                    onChange={toggleAll}
                  />
                </th>
                <ColumnHeads />
                <th className="action">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {batch.results.map((r) => (
                <tr
                  key={r.id}
                  onClick={(e) => (e.target as Element).closest('a, button') || navigate(`/results/${r.id}`)}
                >
                  <td className="check" onClick={(e) => e.stopPropagation()}>
                    {!SENT.has(r.status) && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.student_name}`}
                        checked={selected.has(r.id)}
                        disabled={!publishable(r)}
                        onChange={() => toggle(r.id)}
                      />
                    )}
                  </td>
                  <td>
                    <Link to={`/results/${r.id}`} className="student">
                      {r.student_name}
                    </Link>
                  </td>
                  <td className="mid">{FILE_LABEL[r.file_type] ?? r.file_type}</td>
                  <td className="mid num">{r.suggested_score ?? '—'}</td>
                  <td className="mid num">{r.final_score ?? '—'}</td>
                  <td className="status">
                    <span className={pillClass(r)}>{statusLabel(r)}</span>
                    {r.error && r.status.includes('ERROR') && <small>{r.error}</small>}
                    {r.claimed_elsewhere && (
                      <small>Already published or pending in another grading run</small>
                    )}
                  </td>
                  <td className="action">
                    {r.status === 'PUBLISH_ERROR_MANUAL_REVIEW' && (
                      <button
                        className="small"
                        disabled={publishing}
                        onClick={() =>
                          publish(
                            [r.id],
                            confirm(`Send ${r.student_name}'s grade again?`, 'Send again', 'Check Canvas first. Cancel if the grade is already there.'),
                          )
                        }
                      >
                        Retry publish
                      </button>
                    )}
                    <ChevronRight size={18} className="chevron" aria-hidden="true" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {batch.results.length === 0 && <p className="center">This assignment has no submissions.</p>}
        <div className="card-footer">
          <span className="muted">{selectedAvailable.length} selected</span>
          <button
            className={publishing ? 'busy' : undefined}
            disabled={publishing || selectedAvailable.length === 0}
            onClick={() =>
              publish(
                selectedAvailable.map((r) => r.id),
                confirm(
                  `Publish ${selectedAvailable.length} ${selectedAvailable.length === 1 ? 'grade' : 'grades'} to Canvas?`,
                  'Publish',
                  'A published grade cannot be published again.',
                ),
              )
            }
          >
            {publishing && <LoaderCircle size={16} className="spin" aria-hidden="true" />}
            Approve and publish ({selectedAvailable.length})
          </button>
        </div>
      </section>

      <p className="footnote">
        Data is deleted on {expires}, 48 hours after upload. Scores and feedback are removed as soon as a grade is published.
      </p>
    </>
  )
}

function Stats({ counts }: { counts?: Batch['counts'] }) {
  return (
    <dl className="stats">
      {STATS.map(({ key, label, Icon, tone }) => (
        <div key={key} className={`card stat ${tone === 'danger' && !counts?.failed ? 'neutral' : tone}`}>
          <dt>
            <Icon size={16} aria-hidden="true" />
            {label}
          </dt>
          <dd>{counts ? counts[key] : <span className="skeleton" style={{ width: 28 }} />}</dd>
        </div>
      ))}
    </dl>
  )
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading submissions">
      <div className="page-header">
        <h2>
          <span className="skeleton" style={{ width: 220 }} />
        </h2>
      </div>
      <Stats />
      <section className="card">
        <div className="card-header">
          <h3>Students</h3>
          <span className="muted">Select reviewed grades to publish</span>
        </div>
        <table className="results">
          <thead>
            <tr>
              <th className="check" />
              <ColumnHeads />
              <th className="action" />
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3, 4, 5].map((n) => (
              <tr key={n}>
                <td className="check" />
                {[120, 60, 24, 24, 110].map((w, i) => (
                  <td key={i} className={columnClass(i)}>
                    <span className="skeleton" style={{ width: w }} />
                  </td>
                ))}
                <td className="action" />
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

function ColumnHeads() {
  return COLUMNS.map((c, i) => (
    <th key={c} className={columnClass(i)}>
      {c}
    </th>
  ))
}

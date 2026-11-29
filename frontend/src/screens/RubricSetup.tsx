import { useEffect, useState, type ReactNode } from 'react'
import { Check, LoaderCircle, Upload } from 'lucide-react'
import { useNavigate } from 'react-router'
import { apiFetch, jsonBody } from '../api/client'
import type { Criterion } from '../api/grading'

interface Course {
  id: string
  name: string
}

interface Assignment {
  id: string
  name: string
  points_possible: number
  supported: boolean
}

interface Rubric {
  criteria: Criterion[]
  max_score: number
}

const EXAMPLE = `Correctness: 10 Produces the expected output
Style: 5 [keywords: comments, naming] Readable, well-named code
Total: 15`

function Step({ n, current, title, aside, children }: { n: number; current: number; title: string; aside?: ReactNode; children: ReactNode }) {
  const state = n < current ? 'done' : n === current ? 'current' : 'upcoming'
  return (
    <section className={`card step-card ${state}`} inert={state === 'upcoming'}>
      <div className="card-header">
        <h3 className="step">
          <span className="step-number">{state === 'done' ? <Check size={14} strokeWidth={3} aria-label="Done" /> : n}</span>
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

export default function RubricSetup() {
  const navigate = useNavigate()
  const [courses, setCourses] = useState<Course[] | Error>()
  const [courseId, setCourseId] = useState('')
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [assignmentId, setAssignmentId] = useState('')
  const [text, setText] = useState('')
  const [rubric, setRubric] = useState<Rubric>()
  const [checkedText, setCheckedText] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState<'file' | 'check' | 'start'>()
  const [dragging, setDragging] = useState(false)

  const loadCourses = () => apiFetch<Course[]>('/api/canvas/courses').then(setCourses, setCourses)
  useEffect(() => {
    loadCourses()
  }, [])

  useEffect(() => {
    if (!courseId) return
    let staleCourse = false
    apiFetch<Assignment[]>(`/api/canvas/courses/${courseId}/assignments`).then(
      (list) => staleCourse || setAssignments(list),
      (e: Error) => staleCourse || setError(e.message),
    )
    return () => {
      staleCourse = true
    }
  }, [courseId])

  async function run(kind: 'file' | 'check' | 'start', task: () => Promise<void>) {
    setBusy(kind)
    setError(undefined)
    try {
      await task()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(undefined)
    }
  }

  const loadFile = (file: File) =>
    run('file', async () => {
      const name = file.name.toLowerCase()
      if (name.endsWith('.txt')) {
        setText(await file.text())
      } else if (name.endsWith('.pdf')) {
        setText((await apiFetch<{ rubric_text: string }>('/api/grading/rubric/pdf', { method: 'POST', body: file })).rubric_text)
      } else {
        throw new Error('Unsupported file type, use a PDF or TXT file.')
      }
    })

  const check = () =>
    run('check', async () => {
      setRubric(await apiFetch<Rubric>('/api/grading/rubric/preview', jsonBody('POST', { rubric_text: text })))
      setCheckedText(text)
    })

  const start = () =>
    run('start', async () => {
      const body = { course_id: courseId, assignment_id: assignmentId, rubric_text: text }
      const { batch_id } = await apiFetch<{ batch_id: string }>('/api/grading/batches', jsonBody('POST', body))
      navigate(`/batches/${batch_id}`)
    })

  if (courses instanceof Error) {
    return (
      <div className="card card-body">
        <p role="alert">Could not load courses. {courses.message}</p>
        <button
          className="secondary"
          onClick={() => {
            setCourses(undefined)
            loadCourses()
          }}
        >
          Try again
        </button>
      </div>
    )
  }

  const assignment = assignments.find((a) => a.id === assignmentId)
  // An edited rubric keeps its last checked preview, dimmed, until it is checked again.
  const checked = rubric !== undefined && checkedText === text
  const mismatch = checked && assignment && rubric.max_score !== assignment.points_possible
  const current = !assignment ? 1 : !checked ? 2 : 3
  return (
    <>
      <div className="page-header">
        <h2>Rubric setup</h2>
      </div>

      <Step
        n={1}
        current={current}
        title="Assignment"
        aside={
          assignment && (
            <span className="muted">Worth {assignment.points_possible} points</span>
          )
        }
      >
        <div className="card-body">
          <div className="fields">
            <label>
              Course
              <select
                value={courseId}
                disabled={!courses}
                onChange={(e) => {
                  setCourseId(e.target.value)
                  setAssignments([])
                  setAssignmentId('')
                }}
              >
                <option value="">{courses ? 'Select a course' : 'Loading courses...'}</option>
                {courses?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={courseId ? undefined : 'disabled'}>
              Assignment
              <select value={assignmentId} onChange={(e) => setAssignmentId(e.target.value)} disabled={!courseId}>
                <option value="">{courseId ? 'Select an assignment' : 'Select a course first'}</option>
                {assignments.map((a) => (
                  <option key={a.id} value={a.id} disabled={!a.supported}>
                    {a.name}
                    {!a.supported && ' (submission type not supported)'}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </Step>

      <Step n={2} current={current} title="Rubric">
        <div className="card-body">
          <label
            className={dragging ? 'dropzone dragging' : 'dropzone'}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              const file = e.dataTransfer.files[0]
              if (file && !busy) loadFile(file)
            }}
          >
            {busy === 'file' ? (
              <>
                <LoaderCircle size={20} className="spin" aria-hidden="true" />
                <span>Reading the file...</span>
              </>
            ) : (
              <>
                <Upload size={20} aria-hidden="true" />
                <strong>Upload a rubric file</strong>
              </>
            )}
            <small>PDF or TXT</small>
            <input
              className="visually-hidden"
              type="file"
              accept=".pdf,.txt"
              disabled={!!busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) loadFile(file)
              }}
            />
          </label>
          <label className="rubric-label">
            Or enter the rubric as text
            <textarea
              rows={8}
              value={text}
              placeholder={EXAMPLE}
              onChange={(e) => {
                setText(e.target.value)
              }}
            />
          </label>
        </div>
        <div className="card-footer">
          <div>
            {error && !checked && <p role="alert">{error}</p>}
          </div>
          <button
            className={busy === 'check' ? 'secondary busy' : 'secondary'}
            onClick={check}
            disabled={!!busy || !text.trim()}
          >
            {busy === 'check' && <LoaderCircle size={16} className="spin" aria-hidden="true" />}
            Check rubric
          </button>
        </div>
      </Step>

      <Step
        n={3}
        current={current}
        title="Review"
        aside={
          rubric && (
            <span className="muted">
              {rubric.criteria.length} {rubric.criteria.length === 1 ? 'criterion' : 'criteria'}
            </span>
          )
        }
      >
        {rubric && (
          <div className="card-scroll">
            <table>
              <thead>
                <tr>
                  <th className="criterion-col">Criterion</th>
                  <th className="points-col">Points</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {rubric.criteria.map((c) => (
                  <tr key={c.criterion_id}>
                    <td>{c.title}</td>
                    <td>{c.max_points}</td>
                    <td>
                      {c.description}
                      {c.keywords.length > 0 && <small>Keywords: {c.keywords.join(', ')}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="card-footer">
          <div role="status">
            {mismatch && (
              <p className="notice warn">
                The rubric totals {rubric.max_score} points but the assignment is worth {assignment.points_possible}.
              </p>
            )}
            {error && checked && <p role="alert">{error}</p>}
          </div>
          <button
            className={busy === 'start' ? 'busy' : undefined}
            onClick={start}
            disabled={!!busy || !assignment?.supported || !checked || !!mismatch}
          >
            {busy === 'start' && <LoaderCircle size={16} className="spin" aria-hidden="true" />}
            Start grading
          </button>
        </div>
      </Step>
    </>
  )
}

import { useEffect, useState } from 'react'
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
  submission_types: string[]
  supported: boolean
}

interface Rubric {
  criteria: Criterion[]
  max_score: number
}

const EXAMPLE = `Correctness: 10 Produces the expected output
Style: 5 [keywords: comments, naming] Readable, well-named code
Total: 15`

export default function RubricSetup() {
  const navigate = useNavigate()
  const [courses, setCourses] = useState<Course[] | Error>()
  const [courseId, setCourseId] = useState('')
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [assignmentId, setAssignmentId] = useState('')
  const [text, setText] = useState('')
  const [rubric, setRubric] = useState<Rubric>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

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

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await task()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const loadFile = (file: File) =>
    run(async () => {
      setRubric(undefined)
      const name = file.name.toLowerCase()
      if (name.endsWith('.txt')) {
        setText(await file.text())
      } else if (name.endsWith('.pdf')) {
        setText((await apiFetch<{ rubric_text: string }>('/api/grading/rubric/pdf', { method: 'POST', body: file })).rubric_text)
      } else {
        throw new Error('Unsupported file type: upload a PDF or TXT rubric.')
      }
    })

  const check = () =>
    run(async () => setRubric(await apiFetch<Rubric>('/api/grading/rubric/preview', jsonBody('POST', { rubric_text: text }))))

  const start = () =>
    run(async () => {
      const body = { course_id: courseId, assignment_id: assignmentId, rubric_text: text }
      const { batch_id } = await apiFetch<{ batch_id: string }>('/api/grading/batches', jsonBody('POST', body))
      navigate(`/batches/${batch_id}`)
    })

  if (courses === undefined) return <p>Connecting to Canvas...</p>
  if (courses instanceof Error) {
    return (
      <>
        <p role="alert">Canvas: {courses.message}</p>
        <button
          onClick={() => {
            setCourses(undefined)
            loadCourses()
          }}
        >
          Try again
        </button>
      </>
    )
  }

  const assignment = assignments.find((a) => a.id === assignmentId)
  const mismatch = rubric && assignment && rubric.max_score !== assignment.points_possible
  
  return (
    <div className="setup-page">
      <div className="setup-heading">
        <h2>Set up grading</h2>
        <p>
          Select an assignment, configure its rubric,
          and start AI-assisted grading.
        </p>
      </div>

      {/* Section 1: Select Assignment */}
      <section className="setup-card">
        <div className="section-heading">
          <span className="step-number">1</span>
          <div>
            <h3>Select Assignment</h3>
            <p>Choose the Canvas course and assignment to grade.</p>
          </div>
        </div>

        <div className="setup-fields">
          <label>
            Course
            <select
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value)
                setAssignments([])
                setAssignmentId('')
              }}
            >
              <option value="">Select a course</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Assignment
            <select
              value={assignmentId}
              disabled={!courseId}
              onChange={(e) => setAssignmentId(e.target.value)}
            >
              <option value="">Select an assignment</option>
              {assignments.map((a) => (
                <option
                  key={a.id}
                  value={a.id}
                  disabled={!a.supported}
                >
                  {a.name}
                  {!a.supported && ' (Not supported)'}
                </option>
              ))}
            </select>
          </label>
        </div>

        {assignment && (
          <div className="assignment-info">
            <strong>{assignment.points_possible} points</strong>
            <span>
              Submission types: {assignment.submission_types.join(', ')}
            </span>
          </div>
        )}
      </section>

      {/* Section 2: Add Rubric */}
      <section className="setup-card">
        <div className="section-heading">
          <span className="step-number">2</span>
          <div>
            <h3>Add Grading Rubric</h3>
            <p>Upload a file or enter grading criteria manually.</p>
          </div>
        </div>

        <div className="upload-area">
          <strong>Upload a rubric</strong>
          <p>Supported formats: PDF and TXT</p>
          <input
            type="file"
            accept=".pdf,.txt"
            disabled={busy}
            aria-label="Upload rubric"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) loadFile(file)
            }}
          />
        </div>

        <div className="setup-divider">
          OR ENTER MANUALLY
        </div>

        <label>
          Rubric Criteria
          <textarea
            rows={8}
            value={text}
            placeholder={EXAMPLE}
            onChange={(e) => {
              setText(e.target.value)
              setRubric(undefined)
            }}
          />
        </label>

        <button
          onClick={check}
          disabled={busy || !text.trim()}
        >
          {busy ? 'Processing...' : 'Check Rubric'}
        </button>
      </section>

      {/* Section 3: Review and Start Grading */}
      <section className="setup-card">
        <div className="section-heading">
          <span className="step-number">3</span>
          <div>
            <h3>Review & Start Grading</h3>
            <p>Verify rubric criteria before starting.</p>
          </div>
        </div>

        {rubric ? (
          <>
            <div className="rubric-summary">
              <div>
                <strong>{rubric.criteria.length}</strong>
                <span>Criteria</span>
              </div>
              <div>
                <strong>{rubric.max_score}</strong>
                <span>Total Points</span>
              </div>
            </div>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Criterion</th>
                    <th>Max Points</th>
                    <th>Expectation</th>
                  </tr>
                </thead>
                <tbody>
                  {rubric.criteria.map((c) => (
                    <tr key={c.criterion_id}>
                      <td>{c.title}</td>
                      <td>{c.max_points}</td>
                      <td>
                        {c.description}
                        {c.keywords.length > 0 &&
                          ` (keywords: ${c.keywords.join(', ')})`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p role="status">
              {rubric.criteria.length} criteria,
              {' '}{rubric.max_score} points total.
              {mismatch &&
                ` The assignment is worth ${assignment.points_possible} points; fix the rubric before grading.`}
            </p>
          </>
        ) : (
          <div className="empty-rubric">
            No rubric validated yet. Enter or upload a rubric,
            then click Check Rubric.
          </div>
        )}

        {error && <p role="alert">{error}</p>}

        <div className="start-grading">
          <p>
            {!assignment
              ? 'Select an assignment before starting grading.'
              : 'Review your rubric before starting.'}
          </p>

          <button
            onClick={start}
            disabled={busy || !assignment?.supported || !rubric || !!mismatch}
          >
            {busy ? 'Processing...' : 'Start Grading →'}
          </button>
        </div>
      </section>
    </div>
  )
}
  
'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, FileText, Loader2, MessageCircle, Paperclip, Send, ShieldAlert, Sparkles, X } from 'lucide-react'
import { uploadFiles } from '@/lib/aiAgent'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

type AssignmentRecord = { id: string; school_id: string; class_id: string; class_name?: string; title: string; instructions: string; due_at: string | null; timezone: string; status: string; version: number; student_count?: number; review_count?: number; created_by: string }
type StudentAssignmentRecord = { id: string; assignment_id: string; student_user_id: string; student_name?: string; assignment_title?: string; class_name?: string; due_at?: string | null; status: string; progress_percent: number; progress_note: string | null; blocker_category: string | null; blocker_summary: string | null; acknowledged_at: string | null; last_progress_at: string | null; submitted_at: string | null; completed_at: string | null }
type SubmissionRecord = { id: string; student_assignment_id: string; student_user_id: string; version: number; response_text: string; attachments: Array<{ asset_id: string; name: string; content_type: string; size: number; uploaded_at?: string }>; submitted_at: string; student_name?: string; assignment_title?: string }
type FeedbackRecord = { id: string; submission_id: string; student_assignment_id: string; author_user_id: string; disposition: string; feedback_text: string; created_at: string }
type StudentView = 'home' | 'pending' | 'active' | 'completed'
type LocalAttachment = { asset_id: string; name: string; content_type: string; size: number; uploaded_at?: string }
type ApiRequest = (path: string, init?: RequestInit, successMessage?: string) => Promise<{ success: boolean; data?: unknown; error?: string }>
type StudentWorkspaceProps = { assignments: AssignmentRecord[]; studentAssignments: StudentAssignmentRecord[]; submissions: SubmissionRecord[]; feedback: FeedbackRecord[]; studentUserId: string; sampleData: boolean; navigationTarget?: StudentView; onNavigationChange?: (view: StudentView) => void; onRequest: ApiRequest; onRefresh: () => void; onProgressAssist: (message: string) => void; agentResponse: ReactNode; agentError: string | null; activeAgentId: string | null }

function formatDate(value: string | null | undefined) {
  if (!value) return 'No deadline set'
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return value
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(timestamp)
}

function formatTimestamp(value: string | null | undefined) {
  if (!value) return 'Not recorded'
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return value
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(timestamp)
}

function statusTone(status: string) {
  if (status === 'Blocked') return 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200'
  if (status === 'Needs Revision') return 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-200'
  if (status === 'Completed') return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
  if (status === 'Submitted') return 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-200'
  return 'border-border bg-muted text-muted-foreground'
}

function StudentMetric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-2xl border border-border bg-card p-3 shadow-sm"><p className="font-serif text-2xl tabular-nums">{value}</p><p className="mt-1 text-xs text-muted-foreground">{label}</p></div>
}

function StudentAssignmentCard({ assignment, onOpen, now }: { assignment: StudentAssignmentRecord; onOpen: () => void; now: number }) {
  const dueTimestamp = assignment.due_at ? Date.parse(assignment.due_at) : Number.NaN
  const overdue = Boolean(now && !Number.isNaN(dueTimestamp) && dueTimestamp < now && !['Completed', 'Cancelled', 'Submitted'].includes(assignment.status))
  return <article className="rounded-2xl border border-border bg-card p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><Badge variant="outline" className={statusTone(assignment.status)}>{assignment.status}</Badge><h3 className="mt-3 truncate text-base font-semibold">{assignment.assignment_title ?? 'Assignment'}</h3><p className="mt-1 text-xs text-muted-foreground">{assignment.class_name ?? 'Class'} · Due {formatDate(assignment.due_at)}</p></div><ArrowRight className="h-5 w-5 shrink-0 text-primary" /></div>{overdue && <p className="mt-3 text-xs font-medium text-destructive">Overdue · update your teacher rather than waiting.</p>}<div className="mt-4 flex items-center justify-between gap-3"><div className="min-w-0 flex-1"><div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Progress</span><span className="tabular-nums">{assignment.progress_percent}%</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, assignment.progress_percent))}%` }} /></div></div><Button variant="outline" size="sm" className="min-h-10 shrink-0 rounded-xl" onClick={onOpen}>Open</Button></div></article>
}

function StudentWorkspace({ assignments, studentAssignments, submissions, feedback, studentUserId, sampleData, navigationTarget = 'home', onNavigationChange, onRequest, onRefresh, onProgressAssist, agentResponse, agentError, activeAgentId }: StudentWorkspaceProps) {
  const [view, setView] = useState<StudentView>(navigationTarget)
  const [selected, setSelected] = useState<StudentAssignmentRecord | null>(null)
  const [responseText, setResponseText] = useState('')
  const [progressNote, setProgressNote] = useState('')
  const [progressPercent, setProgressPercent] = useState(0)
  const [attachments, setAttachments] = useState<LocalAttachment[]>([])
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [blockerOpen, setBlockerOpen] = useState(false)
  const [blockerNote, setBlockerNote] = useState('')
  const [blockerCategory, setBlockerCategory] = useState('understanding')
  const [showProgress, setShowProgress] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [now, setNow] = useState(0)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setNow(Date.now())
    const interval = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(interval)
  }, [])
  useEffect(() => { if (navigationTarget !== view && !selected) setView(navigationTarget) }, [navigationTarget, selected, view])

  const displayAssignments = useMemo(() => studentAssignments.filter((item) => item.student_user_id === studentUserId), [studentAssignments, studentUserId])
  const displaySubmissions = useMemo(() => submissions.filter((item) => item.student_user_id === studentUserId), [studentUserId, submissions])
  const displayFeedback = feedback
  const assignmentById = useMemo(() => new Map(assignments.map((assignment) => [assignment.id, assignment])), [assignments])
  const filtered = view === 'pending' ? displayAssignments.filter((item) => item.status === 'Assigned') : view === 'active' ? displayAssignments.filter((item) => ['Acknowledged', 'In Progress', 'Blocked', 'Needs Revision'].includes(item.status)) : view === 'completed' ? displayAssignments.filter((item) => ['Completed', 'Cancelled'].includes(item.status)) : displayAssignments
  const selectedSubmissions = selected ? displaySubmissions.filter((submission) => submission.student_assignment_id === selected.id).sort((left, right) => right.version - left.version) : []
  const selectedSubmission = selectedSubmissions[0]
  const selectedFeedback = selected ? displayFeedback.filter((item) => item.student_assignment_id === selected.id).sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at)) : []
  const selectedAssignment = selected ? assignmentById.get(selected.assignment_id) : undefined

  const navigate = (nextView: StudentView) => { setView(nextView); onNavigationChange?.(nextView) }
  const openAssignment = (assignment: StudentAssignmentRecord) => {
    const latest = displaySubmissions.filter((submission) => submission.student_assignment_id === assignment.id).sort((left, right) => right.version - left.version)[0]
    setSelected(assignment)
    setResponseText(assignment.status === 'Needs Revision' ? '' : latest?.response_text ?? '')
    setAttachments(assignment.status === 'Needs Revision' ? [] : latest?.attachments ?? [])
    setProgressPercent(assignment.progress_percent)
    setProgressNote(assignment.progress_note ?? '')
    setBlockerNote(assignment.blocker_summary ?? '')
    setBlockerCategory(assignment.blocker_category ?? 'understanding')
    setUploadError(null)
    setShowProgress(false)
    setShowHistory(false)
  }
  const transition = async (status: 'Acknowledged' | 'In Progress' | 'Blocked') => {
    if (!selected) return
    if (status === 'Blocked' && !blockerNote.trim()) return
    setSaving(true)
    try {
      await onRequest(`/api/student-assignments/${selected.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, progress_percent: status === 'Acknowledged' ? Math.max(progressPercent, 1) : progressPercent, progress_note: status === 'Blocked' ? blockerNote.trim() : progressNote.trim(), blocker_category: status === 'Blocked' ? blockerCategory : null, blocker_summary: status === 'Blocked' ? blockerNote.trim() : null }) }, status === 'Blocked' ? 'Blocker shared with your teacher.' : status === 'Acknowledged' ? 'Assignment acknowledged.' : 'Progress update saved.')
      setBlockerOpen(false)
      setSelected(null)
      onRefresh()
    } finally { setSaving(false) }
  }
  const uploadAttachment = async (file: File) => {
    const result = await uploadFiles(file)
    if (!result.success || !Array.isArray(result.asset_ids) || result.asset_ids.length === 0) throw new Error(result.error ?? 'The file could not be uploaded.')
    setAttachments((current) => [...current, { asset_id: result.asset_ids[0], name: file.name, content_type: file.type || 'application/octet-stream', size: file.size, uploaded_at: new Date().toISOString() }])
  }
  const uploadAttachments = async (files: File[]) => {
    if (files.length === 0) return
    setUploading(true)
    setUploadError(null)
    try {
      for (const file of files) await uploadAttachment(file)
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'One or more files could not be uploaded.')
    } finally { setUploading(false) }
  }
  const submitWork = async () => {
    if (!selected || (!responseText.trim() && attachments.length === 0)) return
    setSaving(true)
    try {
      await onRequest('/api/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ student_assignment_id: selected.id, response_text: responseText.trim(), attachments }) }, selected.status === 'Needs Revision' ? 'Revision resubmitted for teacher review.' : 'Work submitted for teacher review.')
      setSelected(null)
      setResponseText('')
      setAttachments([])
      onRefresh()
    } finally { setSaving(false) }
  }

  return <div className="space-y-5">
    {!selected && <><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Student workspace</p><h1 className="mt-1 font-serif text-3xl leading-tight tracking-tight text-balance sm:text-4xl">Your next good step.</h1><p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">A private view of your pending, active, and completed work. Acknowledge, ask for help, and submit when ready.</p></div><div className="grid grid-cols-3 gap-2"><StudentMetric label="Pending" value={displayAssignments.filter((item) => item.status === 'Assigned').length} /><StudentMetric label="Active" value={displayAssignments.filter((item) => ['Acknowledged', 'In Progress', 'Blocked', 'Needs Revision'].includes(item.status)).length} /><StudentMetric label="Done" value={displayAssignments.filter((item) => item.status === 'Completed').length} /></div><section className="rounded-3xl bg-primary p-5 text-primary-foreground shadow-lg shadow-primary/15"><div className="flex items-start justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary-foreground/70">Keep going</p><h2 className="mt-2 font-serif text-3xl leading-tight">Progress is a conversation.</h2><p className="mt-3 text-sm leading-6 text-primary-foreground/80">If something is unclear, tell your teacher early. A blocker pauses generic reminders and opens a caring follow-up.</p></div><MessageCircle className="h-5 w-5 shrink-0 text-primary-foreground/70" /></div><Button className="mt-5 min-h-11 rounded-xl bg-background text-foreground hover:bg-background/90" onClick={() => navigate('active')}>Open active work <ArrowRight className="ml-2 h-4 w-4" /></Button></section></>}
    {!selected && <section className="space-y-3"><div className="flex items-center justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{view === 'home' ? 'All work' : `${view} work`}</p><h2 className="mt-1 text-lg font-semibold">Assignments</h2></div><Button variant="ghost" className="min-h-10 rounded-xl text-primary" onClick={() => navigate(view === 'home' ? 'pending' : 'home')}>{view === 'home' ? 'See pending' : 'See all'} <ArrowRight className="ml-1 h-4 w-4" /></Button></div>{filtered.length === 0 ? <div className="rounded-3xl border border-dashed border-border bg-card p-8 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" /><h2 className="mt-3 text-lg font-semibold">Nothing here yet</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">When your teacher assigns work, it will appear in this view. Your private records remain empty until then.</p></div> : <div className="space-y-3">{filtered.map((assignment) => <StudentAssignmentCard key={assignment.id} assignment={assignment} onOpen={() => openAssignment(assignment)} now={now} />)}</div>}</section>}
    {!selected && <p className="text-center text-[11px] leading-5 text-muted-foreground">{sampleData ? 'Sample Data is on; only returned student records are shown.' : 'Sample Data is off; only your authenticated student records are shown.'}</p>}
    {selected && <section className="space-y-4"><Button variant="ghost" className="min-h-10 rounded-xl px-2" onClick={() => setSelected(null)}><ArrowLeft className="mr-2 h-4 w-4" />Back to assignments</Button><div className="rounded-3xl bg-primary p-5 text-primary-foreground shadow-lg shadow-primary/15"><div className="flex items-start justify-between gap-3"><Badge className="bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/15">{selected.status}</Badge><span className="text-xs text-primary-foreground/70">{selected.class_name ?? 'Your class'}</span></div><h1 className="mt-3 font-serif text-3xl leading-tight">{selected.assignment_title ?? 'Assignment'}</h1><p className="mt-2 text-sm text-primary-foreground/80">Due {formatDate(selected.due_at)} · Teacher review after submission</p></div><div className="rounded-2xl border border-border bg-card p-4 shadow-sm"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Instructions</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{selectedAssignment?.instructions ?? 'Follow your teacher’s instructions and show your working. If a step is unclear, report it rather than guessing.'}</p></div>{selectedFeedback.length > 0 && <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 dark:border-orange-900/50 dark:bg-orange-950/30"><div className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-orange-700 dark:text-orange-300" /><p className="font-medium text-orange-900 dark:text-orange-100">Teacher feedback</p></div>{selectedFeedback.map((item) => <div key={item.id} className="mt-3 border-t border-orange-200/70 pt-3 text-sm dark:border-orange-900/50"><div className="flex flex-wrap items-center justify-between gap-2"><Badge variant="outline" className="border-orange-300 text-orange-800 dark:text-orange-200">{item.disposition}</Badge><span className="text-xs text-orange-800/70 dark:text-orange-200/70">{formatTimestamp(item.created_at)}</span></div><p className="mt-2 leading-6 text-orange-950 dark:text-orange-100">{item.feedback_text}</p><p className="mt-2 text-[11px] text-orange-800/70 dark:text-orange-200/70">Teacher account · {item.author_user_id}</p></div>)}</div>}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm"><div className="flex items-center justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Your progress</p><h2 className="mt-1 text-lg font-semibold">{progressPercent}% complete</h2></div>{!['Submitted', 'Completed', 'Cancelled'].includes(selected.status) && <Button variant="outline" className="min-h-10 rounded-xl" onClick={() => setShowProgress((value) => !value)}>Update</Button>}</div><div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }} /></div>{showProgress && <div className="mt-4 space-y-3"><label className="block text-xs font-medium text-muted-foreground" htmlFor="student-progress">Progress percentage</label><input id="student-progress" type="range" min="0" max="100" value={progressPercent} onChange={(event) => setProgressPercent(Number(event.target.value))} className="w-full accent-primary" /><Textarea className="min-h-20 resize-none rounded-xl" value={progressNote} onChange={(event) => setProgressNote(event.target.value)} placeholder="What did you finish or learn?" /><div className="flex flex-wrap gap-2"><Button className="min-h-11 rounded-xl" disabled={saving} onClick={() => void transition(progressPercent > 0 ? 'In Progress' : 'Acknowledged')}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Save progress</Button><Button variant="outline" className="min-h-11 rounded-xl" onClick={() => onProgressAssist(`Interpret this student progress note for ${selected.assignment_title ?? 'the assignment'}: ${progressNote}. Current progress: ${progressPercent}%.`)} disabled={!progressNote.trim() || Boolean(activeAgentId)}><Sparkles className="mr-2 h-4 w-4" />Ask for help writing it</Button></div></div>}</div>
      <div className="grid gap-2 sm:grid-cols-3">{selected.status === 'Assigned' && <Button className="min-h-12 rounded-xl" disabled={saving} onClick={() => void transition('Acknowledged')}><CheckCircle2 className="mr-2 h-4 w-4" />Acknowledge</Button>}{!['Completed', 'Cancelled', 'Submitted'].includes(selected.status) && <Button variant="outline" className="min-h-12 rounded-xl" onClick={() => setBlockerOpen(true)}><ShieldAlert className="mr-2 h-4 w-4" />I’m blocked</Button>}{selected.status === 'Needs Revision' || selected.status === 'In Progress' || selected.status === 'Acknowledged' ? <Button variant="outline" className="min-h-12 rounded-xl" onClick={() => document.getElementById('response-composer')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}><Send className="mr-2 h-4 w-4" />{selected.status === 'Needs Revision' ? 'Revise work' : 'Prepare submission'}</Button> : null}</div>
      {['Assigned', 'Acknowledged', 'In Progress', 'Blocked', 'Needs Revision'].includes(selected.status) && <div id="response-composer" className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{selected.status === 'Needs Revision' ? 'Revision response' : 'Your response'}</p><h2 className="mt-1 text-lg font-semibold">{selected.status === 'Needs Revision' ? 'Resubmit with the next step.' : 'Submit when ready'}</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Text, a file, or both. Uploads create durable asset IDs; the authenticated submission action changes your assignment state.</p></div><Textarea className="min-h-32 resize-none rounded-xl" value={responseText} onChange={(event) => setResponseText(event.target.value)} placeholder="Explain your answer or share your working…" /><input ref={fileInputRef} type="file" multiple accept="image/*,.pdf,.txt,.md,.doc,.docx,.xls,.xlsx,.csv" className="hidden" onChange={(event) => { const files = Array.from(event.currentTarget.files ?? []); void uploadAttachments(files); event.currentTarget.value = '' }} /><Button variant="outline" className="min-h-11 w-full rounded-xl" onClick={() => fileInputRef.current?.click()} disabled={uploading}>{uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Paperclip className="mr-2 h-4 w-4" />}Add a photo or file</Button>{uploadError && <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /><span>{uploadError}</span><Button variant="ghost" size="icon" className="ml-auto h-8 w-8 rounded-lg" onClick={() => setUploadError(null)} aria-label="Dismiss upload error"><X className="h-3.5 w-3.5" /></Button></div>}{attachments.length > 0 && <div className="space-y-2">{attachments.map((attachment) => <div key={attachment.asset_id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2"><span className="flex min-w-0 items-center gap-2 text-sm"><FileText className="h-4 w-4 shrink-0 text-primary" /><span className="truncate">{attachment.name}</span></span><Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-lg" onClick={() => setAttachments((current) => current.filter((item) => item.asset_id !== attachment.asset_id))} aria-label={`Remove ${attachment.name}`}><X className="h-4 w-4" /></Button></div>)}</div>}<Button className="min-h-12 w-full rounded-xl" disabled={saving || uploading || (!responseText.trim() && attachments.length === 0)} onClick={() => void submitWork()}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}{selected.status === 'Needs Revision' ? 'Resubmit for review' : 'Submit for review'}</Button></div>}
      {selectedSubmissions.length > 0 && <section className="rounded-2xl border border-border bg-card p-4 shadow-sm"><div className="flex items-center justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Submission history</p><h2 className="mt-1 text-lg font-semibold">{selectedSubmissions.length} version{selectedSubmissions.length === 1 ? '' : 's'}</h2></div><Button variant="outline" className="min-h-10 rounded-xl" onClick={() => setShowHistory((value) => !value)}>{showHistory ? 'Hide' : 'View'} history</Button></div>{showHistory && <div className="mt-4 space-y-3">{selectedSubmissions.map((submission) => <div key={submission.id} className="rounded-xl border border-border p-3"><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">Version {submission.version}</p><span className="text-xs text-muted-foreground">{formatTimestamp(submission.submitted_at)}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{submission.response_text || 'File submission only.'}</p>{Array.isArray(submission.attachments) && submission.attachments.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{submission.attachments.map((attachment) => <Badge key={attachment.asset_id} variant="outline">{attachment.name} · {Math.round(attachment.size / 1000)} KB</Badge>)}</div>}</div>)}</div>}</section>}
    </section>}
    {blockerOpen && selected && <div className="fixed inset-0 z-50 flex items-end bg-foreground/20 p-3 sm:items-center sm:justify-center" onClick={() => setBlockerOpen(false)}><section className="w-full max-w-md rounded-3xl border border-border bg-card p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-destructive">Ask for help</p><h2 className="mt-1 text-xl font-semibold">What is blocking you?</h2></div><Button variant="ghost" size="icon" className="h-10 w-10 rounded-xl" onClick={() => setBlockerOpen(false)} aria-label="Close blocker form"><X className="h-4 w-4" /></Button></div><div className="mt-5 space-y-4"><div><label className="text-sm font-medium" htmlFor="blocker-category">Blocker type</label><select id="blocker-category" className="mt-2 min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" value={blockerCategory} onChange={(event) => setBlockerCategory(event.target.value)}><option value="understanding">I need help understanding</option><option value="time">I need more time</option><option value="resources">I need a resource</option><option value="technical">A technical issue</option><option value="personal">Something personal</option><option value="other">Something else</option></select></div><div><label className="text-sm font-medium" htmlFor="blocker-note">Note for your teacher</label><Textarea id="blocker-note" className="mt-2 min-h-28 resize-none rounded-xl" value={blockerNote} onChange={(event) => setBlockerNote(event.target.value)} placeholder="Tell your teacher what would help…" /></div><Button className="min-h-12 w-full rounded-xl" disabled={saving || !blockerNote.trim()} onClick={() => void transition('Blocked')}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldAlert className="mr-2 h-4 w-4" />}Share blocker</Button><p className="text-center text-xs leading-5 text-muted-foreground">Blocked work is visible to authorized teachers and excluded from generic reminders.</p></div></section></div>}
    {agentError && <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-muted-foreground"><div className="flex gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /><p><span className="font-medium text-destructive">Assistant unavailable.</span> {agentError} You can continue with deterministic progress and submission controls.</p></div></div>}
    {agentResponse}
  </div>
}

export default StudentWorkspace

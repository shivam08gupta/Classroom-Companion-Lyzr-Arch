'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AuthProvider, LoginForm, ProtectedRoute, RegisterForm, useAuth } from 'lyzr-architect-pg/client'
import { Toaster, toast } from 'sonner'
import { callAIAgent } from '@/lib/aiAgent'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Loader2, Bell, BookOpenCheck, Check, ChevronRight, CircleUserRound, Moon, ShieldCheck, Sparkles, Sun, X } from 'lucide-react'
import TeacherWorkspace from '@/app/sections/teacher-workspace'
import StudentWorkspace from '@/app/sections/student-workspace'
import CoordinatorWorkspace from '@/app/sections/coordinator-workspace'

const AGENT_ID = '6b26345107b97d4d33aaccc5'

type AgentMode = 'assignment_interpretation' | 'progress_interpretation' | 'activity_summary' | 'reminder_wording'

type AgentResult = {
  mode: AgentMode | null
  assignment_interpretation: {
    normalized_title: string
    normalized_instructions: string
    due_date_candidate: string | null
    timezone: string | null
    confidence: number
    assumptions: string[]
    ambiguity_flags: string[]
    requires_confirmation: boolean
  } | null
  progress_interpretation: {
    normalized_note: string
    suggested_status: 'Assigned' | 'Acknowledged' | 'In Progress' | 'Blocked' | 'Submitted' | 'Needs Revision' | 'Completed' | 'Cancelled' | null
    suggested_progress_percent: number | null
    blocker_category: 'understanding' | 'time' | 'resources' | 'technical' | 'personal' | 'other' | null
    blocker_summary: string
    needs_teacher_follow_up: boolean
    confidence: number
    evidence: string[]
  } | null
  activity_summary: {
    summary: string
    completed_actions: string[]
    attention_items: string[]
    next_actions: string[]
    confidence: number
  } | null
  reminder_wording: {
    title: string
    body: string
    short_body: string
    tone: 'supportive' | 'neutral' | 'urgent'
    call_to_action: string
    personalization_notes: string
    placeholders_used: string[]
  } | null
  error_code: string | null
  error_details: string | null
}

type AgentPayload = {
  status: 'success' | 'error'
  result: AgentResult
  message: string
  metadata: { agent_name: string; timestamp: string }
}

type ApiEnvelope<T> = { success: boolean; data?: T; error?: string; seeded?: boolean }

type ProfileContext = {
  profile: { id: string; user_id: string; display_name: string; preferred_name: string | null; is_active: boolean }
  roles: string[]
  memberships: Array<{ school_id: string; school_name: string; role: string; class_id?: string; class_name?: string; class_role?: string }>
  telegram: { linked: boolean; username?: string | null; configured: boolean }
}

type AssignmentRecord = {
  id: string
  school_id: string
  class_id: string
  class_name?: string
  title: string
  instructions: string
  due_at: string | null
  timezone: string
  status: string
  version: number
  student_count?: number
  review_count?: number
  created_by: string
}

type StudentAssignmentRecord = {
  id: string
  assignment_id: string
  student_user_id: string
  student_name?: string
  assignment_title?: string
  class_name?: string
  due_at?: string | null
  status: string
  progress_percent: number
  progress_note: string | null
  blocker_category: string | null
  blocker_summary: string | null
  acknowledged_at: string | null
  last_progress_at: string | null
  submitted_at: string | null
  completed_at: string | null
}

type SubmissionRecord = {
  id: string
  student_assignment_id: string
  student_user_id: string
  version: number
  response_text: string
  attachments: Array<{ asset_id: string; name: string; content_type: string; size: number; uploaded_at?: string }>
  submitted_at: string
  student_name?: string
  assignment_title?: string
}

type FeedbackRecord = {
  id: string
  submission_id: string
  student_assignment_id: string
  author_user_id: string
  disposition: string
  feedback_text: string
  created_at: string
}

type ActivityRecord = {
  id: string
  event_type: string
  details: Record<string, unknown> | null
  created_at: string
  actor_user_id: string | null
  assignment_id?: string | null
  student_assignment_id?: string | null
}

type ReminderRecord = {
  id: string
  student_assignment_id: string
  reminder_type: string
  status: string
  planned_at: string
  attempts: number
  last_error: string | null
  idempotency_key: string
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, index) => index % 2 === 1 ? <strong key={index} className="font-semibold">{part}</strong> : part)
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, index) => {
        if (line.startsWith('### ')) return <h4 key={index} className="mt-3 text-sm font-semibold">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={index} className="mt-3 text-base font-semibold">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={index} className="mt-4 text-lg font-bold">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={index} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={index} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={index} className="h-1" />
        return <p key={index} className="text-sm leading-6">{formatInline(line)}</p>
      })}
    </div>
  )
}

function AgentResponsePanel({ payload }: { payload: AgentPayload }) {
  const result = payload.result
  const list = (values: string[] | undefined) => Array.isArray(values) && values.length > 0 ? (
    <ul className="space-y-1.5">
      {values.map((value, index) => <li key={index} className="flex gap-2 text-sm leading-5"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{value}</li>)}
    </ul>
  ) : <p className="text-sm text-muted-foreground">None noted.</p>

  return (
    <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Advisory output</p>
          <h3 className="mt-1 text-base font-semibold">{result?.mode?.replaceAll('_', ' ') ?? 'Assistant result'}</h3>
        </div>
        <Badge variant="outline" className="shrink-0">{Math.round((result?.assignment_interpretation?.confidence ?? result?.progress_interpretation?.confidence ?? result?.activity_summary?.confidence ?? 0) * 100)}% confidence</Badge>
      </div>
      <p className="text-sm leading-6">{payload.message}</p>
      <div className="rounded-xl border border-border bg-card p-3 text-sm">
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><Sparkles className="h-3.5 w-3.5 text-primary" />{payload.metadata.agent_name} · {payload.metadata.timestamp}</div>
        {result?.assignment_interpretation && (
          <div className="mt-3 space-y-3">
            <div><p className="font-medium">Suggested title</p><p className="text-muted-foreground">{result.assignment_interpretation.normalized_title}</p></div>
            <div><p className="font-medium">Normalized instructions</p>{renderMarkdown(result.assignment_interpretation.normalized_instructions)}</div>
            <div className="grid grid-cols-2 gap-3 text-xs"><div><p className="text-muted-foreground">Due candidate</p><p className="font-medium">{result.assignment_interpretation.due_date_candidate ?? 'Not found'}</p></div><div><p className="text-muted-foreground">Timezone</p><p className="font-medium">{result.assignment_interpretation.timezone ?? 'Not found'}</p></div></div>
            <div><p className="mb-1 font-medium">Assumptions</p>{list(result.assignment_interpretation.assumptions)}</div>
            <div><p className="mb-1 font-medium">Ambiguity flags</p>{list(result.assignment_interpretation.ambiguity_flags)}</div>
            <Badge variant={result.assignment_interpretation.requires_confirmation ? 'secondary' : 'default'}>{result.assignment_interpretation.requires_confirmation ? 'Teacher confirmation required' : 'No confirmation requested'}</Badge>
          </div>
        )}
        {result?.progress_interpretation && (
          <div className="mt-3 space-y-3">
            <div><p className="font-medium">Normalized note</p>{renderMarkdown(result.progress_interpretation.normalized_note)}</div>
            <div className="grid grid-cols-2 gap-3 text-xs"><div><p className="text-muted-foreground">Suggested status</p><p className="font-medium">{result.progress_interpretation.suggested_status ?? 'No change'}</p></div><div><p className="text-muted-foreground">Suggested progress</p><p className="font-medium">{result.progress_interpretation.suggested_progress_percent ?? 'No change'}{result.progress_interpretation.suggested_progress_percent == null ? '' : '%'}</p></div></div>
            <div><p className="text-muted-foreground">Blocker category</p><p className="font-medium">{result.progress_interpretation.blocker_category ?? 'None'}</p><p className="mt-1 text-sm text-muted-foreground">{result.progress_interpretation.blocker_summary}</p></div>
            <div><p className="mb-1 font-medium">Evidence</p>{list(result.progress_interpretation.evidence)}</div>
            <Badge variant={result.progress_interpretation.needs_teacher_follow_up ? 'destructive' : 'outline'}>{result.progress_interpretation.needs_teacher_follow_up ? 'Teacher follow-up suggested' : 'No teacher follow-up suggested'}</Badge>
          </div>
        )}
        {result?.activity_summary && (
          <div className="mt-3 space-y-3">
            <div><p className="font-medium">Summary</p>{renderMarkdown(result.activity_summary.summary)}</div>
            <div><p className="mb-1 font-medium">Completed actions</p>{list(result.activity_summary.completed_actions)}</div>
            <div><p className="mb-1 font-medium">Attention items</p>{list(result.activity_summary.attention_items)}</div>
            <div><p className="mb-1 font-medium">Next actions</p>{list(result.activity_summary.next_actions)}</div>
          </div>
        )}
        {result?.reminder_wording && (
          <div className="mt-3 space-y-3">
            <div><p className="font-medium">{result.reminder_wording.title}</p>{renderMarkdown(result.reminder_wording.body)}</div>
            <div className="rounded-lg bg-muted p-2 text-sm">{result.reminder_wording.short_body}</div>
            <div className="grid grid-cols-2 gap-3 text-xs"><div><p className="text-muted-foreground">Tone</p><p className="font-medium capitalize">{result.reminder_wording.tone}</p></div><div><p className="text-muted-foreground">Call to action</p><p className="font-medium">{result.reminder_wording.call_to_action}</p></div></div>
            <div><p className="text-muted-foreground">Personalization notes</p><p className="text-sm">{result.reminder_wording.personalization_notes}</p></div>
            <div><p className="mb-1 text-xs font-medium text-muted-foreground">Placeholders used</p>{list(result.reminder_wording.placeholders_used)}</div>
          </div>
        )}
        {(result?.error_code || result?.error_details) && <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"><p className="font-medium text-destructive">Assistant error details</p><p>{result.error_code ?? 'Unknown error'}</p><p className="mt-1 text-muted-foreground">{result.error_details ?? 'No additional details.'}</p></div>}
      </div>
    </div>
  )
}

function AuthScreen() {
  const [isLogin, setIsLogin] = useState(true)
  return (
    <main className="min-h-screen bg-background px-5 pb-10 pt-[env(safe-area-inset-top)] text-foreground antialiased">
      <div className="mx-auto flex min-h-[calc(100svh-2rem)] w-full max-w-md flex-col justify-center py-10">
        <div className="mb-8 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><BookOpenCheck className="h-5 w-5" /></div><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Greenfield Public School</p><p className="text-lg font-semibold tracking-tight">Classroom Companion</p></div></div>
        <div className="mb-6"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Secure school workspace</p><h1 className="mt-2 font-serif text-4xl leading-tight tracking-tight">Keep every learner moving.</h1><p className="mt-3 max-w-sm text-pretty text-sm leading-6 text-muted-foreground">Assignments, progress, and caring follow-up in one focused workspace for teachers, students, and coordinators.</p></div>
        <div className="rounded-3xl border border-border bg-card p-5 shadow-lg shadow-primary/5">
          <div className="mb-5 flex items-center justify-between"><div><h2 className="text-base font-semibold">{isLogin ? 'Welcome back' : 'Create your school account'}</h2><p className="mt-1 text-xs text-muted-foreground">Use an individual account on shared devices.</p></div><ShieldCheck className="h-5 w-5 text-primary" /></div>
          {isLogin ? <LoginForm onSwitchToRegister={() => setIsLogin(false)} /> : <RegisterForm onSwitchToLogin={() => setIsLogin(true)} />}
        </div>
        <p className="mt-5 text-center text-xs leading-5 text-muted-foreground">Telegram identity linking is available only after secure sign-in. Never share your password.</p>
      </div>
    </main>
  )
}

async function parseResponse<T>(response: Response, endpoint = 'request'): Promise<ApiEnvelope<T>> {
  const contentType = response.headers.get('content-type') ?? ''
  const body: unknown = contentType.includes('application/json') ? await response.json().catch(() => null) : null
  if (!body || typeof body !== 'object') {
    return { success: false, error: `${endpoint} returned HTTP ${response.status} with ${contentType || 'an unknown content type'} instead of JSON.` }
  }
  const envelope = body as ApiEnvelope<T>
  if (!response.ok && !envelope.error) return { ...envelope, success: false, error: `${endpoint} failed with HTTP ${response.status}.` }
  return envelope
}

function WorkspaceLoading() {
  return <div className="flex min-h-[65svh] items-center justify-center"><div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground shadow-sm"><Loader2 className="h-4 w-4 animate-spin text-primary" />Loading your school workspace…</div></div>
}

function WorkspaceApp() {
  const { user, isLoading, authFetch, logout } = useAuth()
  const [profileContext, setProfileContext] = useState<ProfileContext | null>(null)
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([])
  const [studentAssignments, setStudentAssignments] = useState<StudentAssignmentRecord[]>([])
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([])
  const [feedback, setFeedback] = useState<FeedbackRecord[]>([])
  const [activity, setActivity] = useState<ActivityRecord[]>([])
  const [reminders, setReminders] = useState<ReminderRecord[]>([])
  const [dataLoading, setDataLoading] = useState(true)
  const [dataError, setDataError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState('')
  const [activeRole, setActiveRole] = useState('teacher')
  const [profileOpen, setProfileOpen] = useState(false)
  const [sampleData, setSampleData] = useState(true)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [agentResponse, setAgentResponse] = useState<AgentPayload | null>(null)
  const [agentError, setAgentError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const seededRef = useRef(false)

  useEffect(() => {
    const savedTheme = window.localStorage.getItem('theme')
    if (savedTheme === 'dark' || savedTheme === 'light') setTheme(savedTheme)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    window.localStorage.setItem('theme', theme)
  }, [theme])

  const loadWorkspace = useCallback(async (seed = false) => {
    if (!user) return
    setDataLoading(true)
    setDataError(null)
    try {
      if (seed) {
        const seedResponse = await authFetch('/api/seed', { method: 'POST' })
        const seedBody = await parseResponse<unknown>(seedResponse, '/api/seed')
        if (!seedResponse.ok || seedBody.success === false) throw new Error(seedBody.error ?? 'Pilot data could not be prepared.')
      }
      const paths = ['/api/profiles', '/api/assignments', '/api/student-assignments', '/api/submissions', '/api/feedback', '/api/activity-events', '/api/reminder-jobs']
      const responses = await Promise.all(paths.map((path) => authFetch(path)))
      const bodies = await Promise.all(responses.map((response, index) => parseResponse<unknown>(response, paths[index])))
      const failed = bodies.find((body) => body.success === false)
      if (failed) throw new Error(failed.error ?? 'Some workspace data could not be loaded.')
      const context = bodies[0].data as ProfileContext | undefined
      if (!context?.profile || !Array.isArray(context.roles)) throw new Error('Your school profile is incomplete. Please retry or contact a coordinator.')
      setProfileContext(context)
      setAssignments(Array.isArray(bodies[1].data) ? bodies[1].data as AssignmentRecord[] : [])
      setStudentAssignments(Array.isArray(bodies[2].data) ? bodies[2].data as StudentAssignmentRecord[] : [])
      setSubmissions(Array.isArray(bodies[3].data) ? bodies[3].data as SubmissionRecord[] : [])
      setFeedback(Array.isArray(bodies[4].data) ? bodies[4].data as FeedbackRecord[] : [])
      setActivity(Array.isArray(bodies[5].data) ? bodies[5].data as ActivityRecord[] : [])
      setReminders(Array.isArray(bodies[6].data) ? bodies[6].data as ReminderRecord[] : [])
      setLastUpdated(new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Workspace data could not be loaded.'
      setDataError(message)
      toast.error(message)
    } finally {
      setDataLoading(false)
    }
  }, [authFetch, user])

  useEffect(() => {
    if (isLoading || !user || seededRef.current) return
    seededRef.current = true
    void loadWorkspace(true)
  }, [isLoading, loadWorkspace, user])

  useEffect(() => {
    const roles = profileContext?.roles
    if (Array.isArray(roles) && roles.length > 0 && !roles.includes(activeRole)) setActiveRole(roles[0])
  }, [activeRole, profileContext])

  const apiRequest = useCallback(async (path: string, init?: RequestInit, successMessage?: string) => {
    try {
      const response = await authFetch(path, init)
      const body = await parseResponse<unknown>(response, path)
      if (!response.ok || body.success === false) {
        const message = body.error ?? 'The requested action could not be completed.'
        toast.error(message)
        throw new Error(message)
      }
      if (successMessage) toast.success(successMessage)
      return body
    } catch (error) {
      if (error instanceof Error) throw error
      const message = 'The requested action could not be completed.'
      toast.error(message)
      throw new Error(message)
    }
  }, [authFetch])

  const runAgent = useCallback(async (mode: AgentMode, message: string) => {
    setAgentResponse(null)
    setAgentError(null)
    setActiveAgentId(AGENT_ID)
    try {
      const response = await callAIAgent(`Mode: ${mode}\nAuthorized context only:\n${message}`, AGENT_ID)
      if (!response.success || response.response?.status !== 'success') {
        const messageText = response.response?.message ?? 'The language assistant is unavailable. Continue manually.'
        setAgentError(messageText)
        toast.error(messageText)
        return
      }
      const payload = response.response?.result as AgentPayload | undefined
      if (!payload || typeof payload !== 'object' || !payload.result || !payload.metadata) {
        const messageText = 'The assistant returned an incomplete advisory payload. Continue manually.'
        setAgentError(messageText)
        toast.error(messageText)
        return
      }
      setAgentResponse(payload)
      toast.success('Advisory suggestion ready for review.')
    } catch (error) {
      const messageText = error instanceof Error ? error.message : 'The language assistant is unavailable. Continue manually.'
      setAgentError(messageText)
      toast.error(messageText)
    } finally {
      setActiveAgentId(null)
    }
  }, [])

  const roleOptions = useMemo(() => Array.isArray(profileContext?.roles) ? profileContext.roles : [], [profileContext])
  const displayName = profileContext?.profile.preferred_name ?? profileContext?.profile.display_name ?? user?.email?.split('@')[0] ?? 'Learner'
  const schoolName = profileContext?.memberships[0]?.school_name ?? 'Greenfield Public School'
  const unreadCount = reminders.filter((item) => item.status === 'scheduled' || item.status === 'pending').length

  if (isLoading || dataLoading) return <WorkspaceLoading />

  return (
    <main className="min-h-screen overflow-x-hidden bg-background text-foreground antialiased">
      <div className="mx-auto min-h-screen w-full max-w-6xl px-4 pb-[calc(6.25rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] sm:px-6 lg:px-10">
        <header className="sticky top-0 z-30 -mx-4 border-b border-border/70 bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
          <div className="mx-auto flex min-h-12 max-w-6xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm"><BookOpenCheck className="h-4 w-4" /></div><div className="min-w-0"><p className="truncate text-sm font-semibold">{activeRole === 'coordinator' ? 'School health' : activeRole === 'student' ? 'My learning' : 'Classroom Companion'}</p><p className="truncate text-xs text-muted-foreground">{activeRole === 'teacher' ? (profileContext?.memberships.find((item) => item.class_name)?.class_name ?? 'Teacher workspace') : schoolName}</p></div></div>
            <div className="flex shrink-0 items-center gap-1.5"><div className="hidden items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1.5 sm:flex"><span className={`h-2 w-2 rounded-full ${activeAgentId ? 'animate-pulse bg-primary' : 'bg-emerald-500'}`} /><span className="text-[11px] text-muted-foreground">{activeAgentId ? 'Assistant working' : 'Assistant ready'}</span></div><Button variant="ghost" size="icon" className="relative h-10 w-10 rounded-xl" aria-label="Notifications"><Bell className="h-4 w-4" />{unreadCount > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] text-primary-foreground">{unreadCount}</span>}</Button><Button variant="outline" size="icon" className="h-10 w-10 rounded-xl" aria-label="Open profile" onClick={() => setProfileOpen(true)}><CircleUserRound className="h-4 w-4" /></Button></div>
          </div>
        </header>

        <section className="pt-5 sm:pt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">{schoolName}</p><p className="mt-1 text-xs text-muted-foreground">{displayName} · {activeRole} · {lastUpdated ? `Updated ${lastUpdated} IST` : 'Live pilot workspace'}</p></div><div className="flex items-center gap-2 rounded-full border border-border bg-card px-2.5 py-1.5"><span className="text-xs font-medium">Sample Data</span><Switch checked={sampleData} onCheckedChange={setSampleData} aria-label="Sample Data" /></div></div>
          {dataError && <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-sm"><div><p className="font-medium text-destructive">Workspace needs attention</p><p className="mt-1 text-muted-foreground">{dataError}</p></div><Button variant="outline" size="sm" className="shrink-0" onClick={() => void loadWorkspace(false)}>Retry</Button></div>}
          {activeRole === 'student' ? <StudentWorkspace studentAssignments={studentAssignments} submissions={submissions} feedback={feedback} sampleData={sampleData} onRequest={apiRequest} onRefresh={() => void loadWorkspace(false)} onProgressAssist={(message) => runAgent('progress_interpretation', message)} agentResponse={agentResponse ? <AgentResponsePanel payload={agentResponse} /> : null} agentError={agentError} activeAgentId={activeAgentId} /> : activeRole === 'coordinator' ? <CoordinatorWorkspace assignments={assignments} studentAssignments={studentAssignments} activity={activity} profileContext={profileContext} sampleData={sampleData} onRefresh={() => void loadWorkspace(false)} /> : <TeacherWorkspace assignments={assignments} studentAssignments={studentAssignments} submissions={submissions} feedback={feedback} reminders={reminders} sampleData={sampleData} onRequest={apiRequest} onRefresh={() => void loadWorkspace(false)} onAssignmentAssist={(message) => runAgent('assignment_interpretation', message)} onSummaryAssist={(message) => runAgent('activity_summary', message)} onReminderAssist={(message) => runAgent('reminder_wording', message)} agentResponse={agentResponse ? <AgentResponsePanel payload={agentResponse} /> : null} agentError={agentError} activeAgentId={activeAgentId} />}
        </section>

        <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[env(safe-area-inset-bottom)] sm:px-6 lg:static lg:mt-10 lg:px-0"><div className="mx-auto max-w-6xl rounded-2xl border border-border bg-card/95 p-1.5 shadow-lg shadow-primary/5 backdrop-blur lg:rounded-xl"><div className="flex items-center justify-between gap-1">
          {(activeRole === 'teacher' ? [{ key: 'home', label: 'Home', icon: '⌂' }, { key: 'assignments', label: 'Assignments', icon: '▤' }, { key: 'attention', label: 'Attention', icon: '!' }, { key: 'review', label: 'Review', icon: '✓' }] : activeRole === 'student' ? [{ key: 'home', label: 'Home', icon: '⌂' }, { key: 'pending', label: 'Pending', icon: '○' }, { key: 'active', label: 'Active', icon: '▶' }, { key: 'completed', label: 'Completed', icon: '✓' }] : [{ key: 'health', label: 'Health', icon: '◫' }, { key: 'classes', label: 'Classes', icon: '▦' }, { key: 'attention', label: 'Attention', icon: '!' }, { key: 'activity', label: 'Activity', icon: '≋' }]).map((item) => <Button key={item.key} variant="ghost" className="min-h-12 flex-1 rounded-xl px-1 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground"><span className="mr-1 text-base leading-none">{item.icon}</span>{item.label}</Button>)}
        </div></div></div>
      </div>

      {profileOpen && <div className="fixed inset-0 z-50 flex items-end bg-foreground/20 p-3 sm:items-center sm:justify-center" onClick={() => setProfileOpen(false)}><section className="w-full max-w-md rounded-3xl border border-border bg-card p-5 shadow-2xl sm:rounded-3xl" onClick={(event) => event.stopPropagation()}><div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-muted sm:hidden" /><div className="flex items-start justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Profile & safety</p><h2 className="mt-1 text-xl font-semibold">{displayName}</h2><p className="mt-1 text-sm text-muted-foreground">{user?.email ?? 'Verified school account'}</p></div><Button variant="ghost" size="icon" className="h-10 w-10 rounded-xl" onClick={() => setProfileOpen(false)} aria-label="Close profile"><X className="h-4 w-4" /></Button></div>
        <div className="mt-5 rounded-2xl border border-border bg-muted/40 p-3"><div className="flex items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-full bg-primary/10 font-semibold text-primary">{displayName.slice(0, 2).toUpperCase()}</div><div><p className="text-sm font-semibold">{schoolName}</p><p className="text-xs text-muted-foreground">Active role: {activeRole}</p></div></div><Badge className="bg-emerald-600 text-white hover:bg-emerald-600">Verified</Badge></div></div>
        <div className="mt-4 space-y-1">{roleOptions.map((role) => <Button key={role} variant={role === activeRole ? 'secondary' : 'ghost'} className="min-h-12 w-full justify-between rounded-xl px-3" onClick={() => { setActiveRole(role); setProfileOpen(false) }}><span className="flex items-center gap-3"><CircleUserRound className="h-4 w-4 text-primary" />Switch to {role}</span>{role === activeRole ? <Check className="h-4 w-4 text-primary" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}</Button>)}</div>
        <div className="mt-4 divide-y divide-border rounded-2xl border border-border"><div className="flex min-h-14 items-center justify-between gap-3 px-3"><span className="flex items-center gap-3 text-sm"><span className="grid h-8 w-8 place-items-center rounded-lg bg-muted">{theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}</span>Appearance</span><div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{theme === 'dark' ? 'Dark' : 'Light'}</span><Switch checked={theme === 'dark'} onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')} aria-label="Toggle dark mode" /></div></div><div className="flex min-h-14 items-center justify-between gap-3 px-3"><span className="flex items-center gap-3 text-sm"><span className="grid h-8 w-8 place-items-center rounded-lg bg-muted"><Bell className="h-4 w-4" /></span>Telegram account</span><Badge variant="outline" className="text-xs">{profileContext?.telegram.linked ? 'Linked' : 'Not configured'}</Badge></div><div className="flex items-center justify-between gap-3 px-3 py-3"><div><p className="text-sm font-medium">Mini App validation</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Signed initData architecture is ready; bot credentials are not configured in this pilot.</p></div><ShieldCheck className="h-4 w-4 shrink-0 text-primary" /></div></div>
        <Button variant="outline" className="mt-4 min-h-12 w-full rounded-xl" onClick={() => setSampleData((value) => !value)}><Sparkles className="mr-2 h-4 w-4" />Sample Data: {sampleData ? 'On' : 'Off'}</Button><Button variant="destructive" className="mt-2 min-h-12 w-full rounded-xl" onClick={() => { setProfileOpen(false); void logout() }}>Sign out securely</Button><p className="mt-3 text-center text-[11px] leading-5 text-muted-foreground">On shared devices, sign out before another student signs in.</p>
      </section></div>}
    </main>
  )
}

export default function Page() {
  return <AuthProvider><Toaster richColors position="top-center" /><ProtectedRoute unauthenticatedFallback={<AuthScreen />}><WorkspaceApp /></ProtectedRoute></AuthProvider>
}

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { AuthProvider, LoginForm, ProtectedRoute, RegisterForm, useAuth } from 'lyzr-architect-pg/client'
import { Toaster, toast } from 'sonner'
import { callAIAgent } from '@/lib/aiAgent'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpenCheck,
  Check,
  ChevronRight,
  CircleUserRound,
  ClipboardCheck,
  ClipboardList,
  House,
  LayoutDashboard,
  Loader2,
  LockKeyhole,
  MapPin,
  Moon,
  PlayCircle,
  School,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  TriangleAlert,
  UsersRound,
  X,
} from 'lucide-react'
import TeacherWorkspace from '@/app/sections/teacher-workspace'
import StudentWorkspace from '@/app/sections/student-workspace'
import CoordinatorWorkspace from '@/app/sections/coordinator-workspace'

const AGENT_ID = '6b26345107b97d4d33aaccc5'
const PILOT_SCHOOL_ID = 'greenfield-public-school'
const PILOT_SCHOOL_NAME = 'Greenfield Public School'
const PILOT_SCHOOL_LOCATION = 'Hyderabad'

type AgentMode = 'assignment_interpretation' | 'progress_interpretation' | 'activity_summary' | 'reminder_wording'
type Theme = 'light' | 'dark'
type Role = 'teacher' | 'student' | 'coordinator'
type TeacherNav = 'home' | 'assignments' | 'attention' | 'review'
type StudentNav = 'home' | 'pending' | 'active' | 'completed'
type CoordinatorNav = 'health' | 'classes' | 'attention' | 'activity'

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

type ProfileMembership = {
  school_id: string
  school_name: string
  role: string
  class_id?: string | null
  class_name?: string | null
  class_role?: string | null
}

type ProfileContext = {
  profile: { id: string; user_id: string; display_name: string; preferred_name: string | null; is_active: boolean }
  roles: string[]
  memberships: ProfileMembership[]
  telegram: { linked: boolean; username?: string | null; configured: boolean }
}

type AuthorizedClass = { school_id: string; class_id: string; class_name: string; class_role: string }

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
  school_id?: string
  event_type: string
  details: Record<string, unknown> | null
  created_at: string
  actor_user_id: string | null
  assignment_id?: string | null
  student_assignment_id?: string | null
}

type ReminderRecord = {
  id: string
  school_id?: string
  student_assignment_id: string
  reminder_type: string
  status: string
  planned_at: string
  attempts: number
  last_error: string | null
  idempotency_key: string
}

const DEMO_CLASSES: AuthorizedClass[] = [
  { school_id: PILOT_SCHOOL_ID, class_id: 'demo-8a', class_name: 'Class 8A', class_role: 'teacher' },
  { school_id: PILOT_SCHOOL_ID, class_id: 'demo-8b', class_name: 'Class 8B', class_role: 'teacher' },
]

function createDemoData(userId: string, role: Role) {
  const dueSoon = new Date(Date.now() + 18 * 60 * 60 * 1000).toISOString()
  const later = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
  const old = new Date(Date.now() - 27 * 60 * 60 * 1000).toISOString()
  const assignments: AssignmentRecord[] = [
    { id: 'demo-linear', school_id: PILOT_SCHOOL_ID, class_id: 'demo-8a', class_name: 'Class 8A', title: 'Linear Equations Practice', instructions: 'Solve questions 1–12 and show each step clearly.', due_at: dueSoon, timezone: 'Asia/Kolkata', status: 'Published', version: 1, student_count: 3, review_count: 1, created_by: 'demo-teacher' },
    { id: 'demo-science', school_id: PILOT_SCHOOL_ID, class_id: 'demo-8b', class_name: 'Class 8B', title: 'Plant Cells Observation', instructions: 'Label the cell diagram and write three observations.', due_at: later, timezone: 'Asia/Kolkata', status: 'Published', version: 1, student_count: 3, review_count: 0, created_by: 'demo-teacher' },
  ]
  const studentId = role === 'student' ? userId : 'demo-student'
  const studentAssignments: StudentAssignmentRecord[] = [
    { id: 'demo-sa-own', assignment_id: 'demo-linear', student_user_id: studentId, student_name: role === 'student' ? 'Demo Student' : 'Riya Sharma (Demo)', assignment_title: 'Linear Equations Practice', class_name: 'Class 8A', due_at: dueSoon, status: role === 'student' ? 'Assigned' : 'Blocked', progress_percent: role === 'student' ? 0 : 28, progress_note: role === 'student' ? null : 'I need help transposing the constant.', blocker_category: role === 'student' ? null : 'understanding', blocker_summary: role === 'student' ? null : 'Needs a worked example.', acknowledged_at: role === 'student' ? null : old, last_progress_at: role === 'student' ? null : old, submitted_at: null, completed_at: null },
    { id: 'demo-sa-kabir', assignment_id: 'demo-linear', student_user_id: 'demo-kabir', student_name: 'Kabir Khan (Demo)', assignment_title: 'Linear Equations Practice', class_name: 'Class 8A', due_at: dueSoon, status: 'Assigned', progress_percent: 0, progress_note: null, blocker_category: null, blocker_summary: null, acknowledged_at: null, last_progress_at: null, submitted_at: null, completed_at: null },
    { id: 'demo-sa-sana', assignment_id: 'demo-linear', student_user_id: 'demo-sana', student_name: 'Sana Patel (Demo)', assignment_title: 'Linear Equations Practice', class_name: 'Class 8A', due_at: dueSoon, status: 'Submitted', progress_percent: 100, progress_note: 'All questions completed.', blocker_category: null, blocker_summary: null, acknowledged_at: old, last_progress_at: new Date().toISOString(), submitted_at: new Date().toISOString(), completed_at: null },
    { id: 'demo-sa-science', assignment_id: 'demo-science', student_user_id: role === 'student' ? userId : 'demo-arjun', student_name: role === 'student' ? 'Demo Student' : 'Arjun Nair (Demo)', assignment_title: 'Plant Cells Observation', class_name: 'Class 8B', due_at: later, status: 'In Progress', progress_percent: 45, progress_note: 'Diagram is labelled.', blocker_category: null, blocker_summary: null, acknowledged_at: old, last_progress_at: new Date().toISOString(), submitted_at: null, completed_at: null },
  ]
  const submissions: SubmissionRecord[] = [{ id: 'demo-submission', student_assignment_id: 'demo-sa-sana', student_user_id: 'demo-sana', version: 1, response_text: 'I isolated each variable and checked by substitution.', attachments: [], submitted_at: new Date().toISOString(), student_name: 'Sana Patel (Demo)', assignment_title: 'Linear Equations Practice' }]
  const activity: ActivityRecord[] = [{ id: 'demo-event', school_id: PILOT_SCHOOL_ID, event_type: 'assignment_published', details: { class_name: 'Class 8A', demo: true }, created_at: new Date().toISOString(), actor_user_id: 'demo-teacher', assignment_id: 'demo-linear' }]
  return { assignments, studentAssignments, submissions, feedback: [] as FeedbackRecord[], activity, reminders: [] as ReminderRecord[] }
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
  const confidence = result?.assignment_interpretation?.confidence ?? result?.progress_interpretation?.confidence ?? result?.activity_summary?.confidence ?? 0

  return (
    <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Advisory output</p>
          <h3 className="mt-1 text-base font-semibold">{result?.mode?.replaceAll('_', ' ') ?? 'Assistant result'}</h3>
        </div>
        <Badge variant="outline" className="shrink-0">{Math.round(confidence * 100)}% confidence</Badge>
      </div>
      <p className="text-sm leading-6">{payload.message}</p>
      <div className="rounded-xl border border-border bg-card p-3 text-sm">
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><Sparkles className="h-3.5 w-3.5 text-primary" />{payload.metadata.agent_name} · {payload.metadata.timestamp}</div>
        {result?.assignment_interpretation && <div className="mt-3 space-y-3"><div><p className="font-medium">Suggested title</p><p className="text-muted-foreground">{result.assignment_interpretation.normalized_title}</p></div><div><p className="font-medium">Normalized instructions</p>{renderMarkdown(result.assignment_interpretation.normalized_instructions)}</div><div className="grid grid-cols-2 gap-3 text-xs"><div><p className="text-muted-foreground">Due candidate</p><p className="font-medium">{result.assignment_interpretation.due_date_candidate ?? 'Not found'}</p></div><div><p className="text-muted-foreground">Timezone</p><p className="font-medium">{result.assignment_interpretation.timezone ?? 'Not found'}</p></div></div><div><p className="mb-1 font-medium">Assumptions</p>{list(result.assignment_interpretation.assumptions)}</div><div><p className="mb-1 font-medium">Ambiguity flags</p>{list(result.assignment_interpretation.ambiguity_flags)}</div><Badge variant={result.assignment_interpretation.requires_confirmation ? 'secondary' : 'default'}>{result.assignment_interpretation.requires_confirmation ? 'Teacher confirmation required' : 'No confirmation requested'}</Badge></div>}
        {result?.progress_interpretation && <div className="mt-3 space-y-3"><div><p className="font-medium">Normalized note</p>{renderMarkdown(result.progress_interpretation.normalized_note)}</div><div className="grid grid-cols-2 gap-3 text-xs"><div><p className="text-muted-foreground">Suggested status</p><p className="font-medium">{result.progress_interpretation.suggested_status ?? 'No change'}</p></div><div><p className="text-muted-foreground">Suggested progress</p><p className="font-medium">{result.progress_interpretation.suggested_progress_percent ?? 'No change'}{result.progress_interpretation.suggested_progress_percent == null ? '' : '%'}</p></div></div><div><p className="text-muted-foreground">Blocker category</p><p className="font-medium">{result.progress_interpretation.blocker_category ?? 'None'}</p><p className="mt-1 text-sm text-muted-foreground">{result.progress_interpretation.blocker_summary}</p></div><div><p className="mb-1 font-medium">Evidence</p>{list(result.progress_interpretation.evidence)}</div><Badge variant={result.progress_interpretation.needs_teacher_follow_up ? 'destructive' : 'outline'}>{result.progress_interpretation.needs_teacher_follow_up ? 'Teacher follow-up suggested' : 'No teacher follow-up suggested'}</Badge></div>}
        {result?.activity_summary && <div className="mt-3 space-y-3"><div><p className="font-medium">Summary</p>{renderMarkdown(result.activity_summary.summary)}</div><div><p className="mb-1 font-medium">Completed actions</p>{list(result.activity_summary.completed_actions)}</div><div><p className="mb-1 font-medium">Attention items</p>{list(result.activity_summary.attention_items)}</div><div><p className="mb-1 font-medium">Next actions</p>{list(result.activity_summary.next_actions)}</div></div>}
        {result?.reminder_wording && <div className="mt-3 space-y-3"><div><p className="font-medium">{result.reminder_wording.title}</p>{renderMarkdown(result.reminder_wording.body)}</div><div className="rounded-lg bg-muted p-2 text-sm">{result.reminder_wording.short_body}</div><div className="grid grid-cols-2 gap-3 text-xs"><div><p className="text-muted-foreground">Tone</p><p className="font-medium capitalize">{result.reminder_wording.tone}</p></div><div><p className="text-muted-foreground">Call to action</p><p className="font-medium">{result.reminder_wording.call_to_action}</p></div></div><div><p className="text-muted-foreground">Personalization notes</p><p className="text-sm">{result.reminder_wording.personalization_notes}</p></div><div><p className="mb-1 text-xs font-medium text-muted-foreground">Placeholders used</p>{list(result.reminder_wording.placeholders_used)}</div></div>}
        {(result?.error_code || result?.error_details) && <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"><p className="font-medium text-destructive">Assistant error details</p><p>{result.error_code ?? 'Unknown error'}</p><p className="mt-1 text-muted-foreground">{result.error_details ?? 'No additional details.'}</p></div>}
      </div>
    </div>
  )
}

function ThemeToggle({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  return <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl" onClick={() => onChange(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>{theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</Button>
}

function SchoolSelection({ theme, onThemeChange, onSelect }: { theme: Theme; onThemeChange: (theme: Theme) => void; onSelect: (schoolId: string) => void }) {
  const comingSoonSchools = ['Riverside Academy · Bengaluru', 'Maple Grove School · Pune']
  return (
    <main className="min-h-screen bg-background px-5 pb-10 pt-[env(safe-area-inset-top)] text-foreground antialiased">
      <div className="mx-auto flex min-h-[calc(100svh-2rem)] w-full max-w-2xl flex-col py-6 sm:justify-center sm:py-12">
        <header className="flex items-center justify-between gap-4"><div className="flex min-w-0 items-center gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><BookOpenCheck className="h-5 w-5" /></div><div className="min-w-0"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Classroom Companion</p><p className="truncate text-lg font-semibold tracking-tight">Choose your school</p></div></div><ThemeToggle theme={theme} onChange={onThemeChange} /></header>
        <section className="mt-12 sm:mt-16"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Secure school entry</p><h1 className="mt-3 max-w-xl font-serif text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">Start with the community you belong to.</h1><p className="mt-4 max-w-lg text-pretty text-sm leading-6 text-muted-foreground">Select your school before signing in. Your workspace opens only after the active membership on your account matches this choice.</p></section>
        <section className="mt-8 space-y-3" aria-label="Schools">
          <Button variant="outline" className="group h-auto min-h-28 w-full justify-between rounded-3xl border-primary/40 bg-primary/5 p-5 text-left shadow-sm transition-colors hover:border-primary hover:bg-primary/10 active:scale-[0.99]" onClick={() => onSelect(PILOT_SCHOOL_ID)}><span className="flex min-w-0 items-start gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground"><School className="h-5 w-5" /></span><span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><span className="text-base font-semibold">{PILOT_SCHOOL_NAME}</span><Badge className="bg-emerald-600 text-white hover:bg-emerald-600">Pilot open</Badge></span><span className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{PILOT_SCHOOL_LOCATION}</span><span className="mt-2 block text-xs leading-5 text-muted-foreground">Teachers, students, and coordinators can sign in with their verified school account.</span></span></span><ArrowRight className="h-5 w-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" /></Button>
          {comingSoonSchools.map((school) => <Button key={school} variant="outline" disabled className="h-auto min-h-24 w-full justify-between rounded-3xl border-border bg-muted/40 p-5 text-left opacity-60 blur-[0.2px]"><span className="flex min-w-0 items-center gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-muted text-muted-foreground"><ShieldCheck className="h-5 w-5" /></span><span className="min-w-0"><span className="block text-base font-semibold text-muted-foreground">{school}</span><span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><LockIcon />Coming soon</span></span></span><span className="text-xs font-medium text-muted-foreground">Unavailable</span></Button>)}
        </section>
        <div className="mt-auto pt-10 sm:mt-12"><div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" /><p className="text-xs leading-5 text-muted-foreground">School selection is a presentation context only. We verify your active membership again after secure sign-in; choosing a card never grants access.</p></div><p className="mt-5 text-center text-[11px] leading-5 text-muted-foreground">Use your own account on shared devices. Sign out before another learner signs in.</p></div>
      </div>
    </main>
  )
}

function LockIcon() { return <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" /> }

function AuthScreen({ schoolName, selectedRole, onRoleChange, onDemoEnter, onBack, theme, onThemeChange }: { schoolName: string; selectedRole: Role; onRoleChange: (role: Role) => void; onDemoEnter: (identity: { id: string; email: string }) => void; onBack: () => void; theme: Theme; onThemeChange: (theme: Theme) => void }) {
  const [isLogin, setIsLogin] = useState(true)
  const [demoEmail, setDemoEmail] = useState('')
  const [demoError, setDemoError] = useState<string | null>(null)
  const [demoLoading, setDemoLoading] = useState(false)
  const roleDetails: Record<Role, { label: string; heading: string; description: string; icon: ComponentType<{ className?: string }> }> = {
    teacher: { label: 'Teacher Login', heading: 'Teacher Sign In', description: 'Open your authorised classes, assignments, attention board, and reviews.', icon: School },
    student: { label: 'Student Login', heading: 'Student Sign In', description: 'Open only your assignments, progress, submissions, and feedback.', icon: CircleUserRound },
    coordinator: { label: 'Coordinator Login', heading: 'Coordinator Sign In', description: 'Open operational health for the school you are authorised to coordinate.', icon: UsersRound },
  }
  const selected = roleDetails[selectedRole]
  const enterDemo = async () => {
    const email = demoEmail.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setDemoError('Enter a valid email address.'); return }
    setDemoLoading(true); setDemoError(null)
    try {
      const response = await fetch('/api/demo-mode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, role: selectedRole }) })
      const payload = await response.json()
      if (!response.ok || !payload?.success || !payload?.data?.session_id) throw new Error(payload?.error ?? 'Prototype access is unavailable.')
      onDemoEnter({ id: payload.data.session_id, email })
    } catch (error) { setDemoError(error instanceof Error ? error.message : 'Prototype access is unavailable.') }
    finally { setDemoLoading(false) }
  }
  return (
    <main className="min-h-screen bg-background px-5 pb-10 pt-[env(safe-area-inset-top)] text-foreground antialiased">
      <div className="mx-auto flex min-h-[calc(100svh-2rem)] w-full max-w-md flex-col justify-center py-10">
        <header className="mb-8 flex items-center justify-between gap-3"><Button variant="ghost" className="min-h-10 rounded-xl px-2" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Change school</Button><ThemeToggle theme={theme} onChange={onThemeChange} /></header>
        <div className="mb-8 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><BookOpenCheck className="h-5 w-5" /></div><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{schoolName} · {PILOT_SCHOOL_LOCATION}</p><p className="text-lg font-semibold tracking-tight">Classroom Companion</p></div></div>
        <div className="mb-6"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Verified school entry</p><h1 className="mt-2 font-serif text-4xl leading-tight tracking-tight">{isLogin ? selected.heading : 'Create your school account'}</h1><p className="mt-3 max-w-sm text-pretty text-sm leading-6 text-muted-foreground">{isLogin ? selected.description : 'Registration creates an individual account only. A verified invitation and membership are still required for the role you choose.'}</p></div>
        <div className="rounded-3xl border border-border bg-card p-5 shadow-lg shadow-primary/5">
          <div className="mb-5 grid grid-cols-3 gap-2" role="tablist" aria-label="Choose login role">
            {(Object.keys(roleDetails) as Role[]).map((role) => { const details = roleDetails[role]; const Icon = details.icon; const active = role === selectedRole; return <button key={role} type="button" role="tab" aria-selected={active} onClick={() => onRoleChange(role)} className={`min-h-[4.75rem] rounded-2xl border px-2 py-2.5 text-center transition-colors ${active ? 'border-primary bg-primary/10 text-primary shadow-sm' : 'border-border bg-background text-muted-foreground hover:border-primary/40'}`}><Icon className="mx-auto h-4 w-4" /><span className="mt-1.5 block text-[11px] font-semibold leading-4">{details.label}</span></button> })}
          </div>
          <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-900/60 dark:bg-amber-950/30"><div className="flex items-start gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" /><div><p className="text-sm font-semibold text-amber-950 dark:text-amber-100">Prototype demo access</p><p className="mt-1 text-xs leading-5 text-amber-900/80 dark:text-amber-100/80">Enter any valid email to open fictional {selectedRole} sample data. This is preview-only and creates no school membership.</p></div></div><label className="mt-3 block text-xs font-medium" htmlFor="demo-email">Email address</label><input id="demo-email" type="email" value={demoEmail} onChange={(event) => setDemoEmail(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void enterDemo() }} placeholder="name@example.com" className="mt-1.5 min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary" />{demoError && <p className="mt-2 text-xs text-destructive">{demoError}</p>}<Button className="mt-3 min-h-11 w-full rounded-xl" onClick={() => void enterDemo()} disabled={demoLoading}>{demoLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlayCircle className="mr-2 h-4 w-4" />}Enter {selectedRole} demo</Button></div>
          <div className="mb-4 flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-muted-foreground"><span className="h-px flex-1 bg-border" />Verified account sign in<span className="h-px flex-1 bg-border" /></div>
          <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="text-base font-semibold">{isLogin ? selected.heading : 'Create your school account'}</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">{isLogin ? selectedRole === 'teacher' ? 'Use the teacher account Greenfield Public School has verified.' : `Use a valid ${selectedRole} email account for this prototype.` : `Signing up creates a demo-capable account but does not assign a production ${selectedRole} role.`}</p></div><ShieldCheck className="h-5 w-5 shrink-0 text-primary" /></div>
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
  if (!body || typeof body !== 'object') return { success: false, error: `${endpoint} returned HTTP ${response.status} with ${contentType || 'an unknown content type'} instead of JSON.` }
  const envelope = body as ApiEnvelope<T>
  if (!response.ok && !envelope.error) return { ...envelope, success: false, error: `${endpoint} failed with HTTP ${response.status}.` }
  return envelope
}

function isProfileContext(value: unknown): value is ProfileContext {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return Boolean(record.profile && Array.isArray(record.roles) && Array.isArray(record.memberships))
}

function WorkspaceLoading() {
  return <div className="flex min-h-[65svh] items-center justify-center"><div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground shadow-sm"><Loader2 className="h-4 w-4 animate-spin text-primary" />Checking your verified school membership…</div></div>
}

function AccessDeniedState({ schoolName, selectedRole, onBackToLogin }: { schoolName: string; selectedRole: Role; onBackToLogin: () => void }) {
  const roleLabel = selectedRole[0].toUpperCase() + selectedRole.slice(1)
  return <main className="min-h-screen bg-background px-5 pb-10 pt-[env(safe-area-inset-top)] text-foreground antialiased"><div className="mx-auto flex min-h-[calc(100svh-2rem)] w-full max-w-md flex-col justify-center"><Button variant="ghost" className="mb-8 min-h-10 w-fit rounded-xl px-2" onClick={onBackToLogin}><ArrowLeft className="mr-2 h-4 w-4" />Back to role login</Button><div className="grid h-14 w-14 place-items-center rounded-2xl bg-destructive/10 text-destructive"><ShieldAlert className="h-7 w-7" /></div><p className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-destructive">{roleLabel} access not granted</p><h1 className="mt-2 font-serif text-4xl leading-tight tracking-tight">This account is not authorised for {selectedRole} access.</h1><p className="mt-4 text-sm leading-6 text-muted-foreground">We checked active memberships for {schoolName}. Choosing Student Login never assigns a student identity, and no private assignment or submission records were opened.</p><div className="mt-8 space-y-2"><Button className="min-h-12 w-full rounded-xl" onClick={onBackToLogin}><ArrowLeft className="mr-2 h-4 w-4" />Choose another login role</Button><p className="text-center text-xs leading-5 text-muted-foreground">If you should have {selectedRole} access, ask your school coordinator to verify your invitation and active membership.</p></div></div></main>
}

function AccessProblemState({ message, onRetry, onBackToLogin }: { message: string; onRetry: () => void; onBackToLogin: () => void }) {
  return <main className="min-h-screen bg-background px-5 pb-10 pt-[env(safe-area-inset-top)] text-foreground antialiased"><div className="mx-auto flex min-h-[calc(100svh-2rem)] w-full max-w-md flex-col justify-center"><Button variant="ghost" className="mb-8 min-h-10 w-fit rounded-xl px-2" onClick={onBackToLogin}><ArrowLeft className="mr-2 h-4 w-4" />Back to role login</Button><div className="grid h-14 w-14 place-items-center rounded-2xl bg-destructive/10 text-destructive"><TriangleAlert className="h-7 w-7" /></div><p className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-destructive">Workspace unavailable</p><h1 className="mt-2 font-serif text-4xl leading-tight tracking-tight">We could not verify your school workspace.</h1><p className="mt-4 text-sm leading-6 text-muted-foreground">{message}</p><div className="mt-8 grid gap-2"><Button className="min-h-12 w-full rounded-xl" onClick={onRetry}><PlayCircle className="mr-2 h-4 w-4" />Retry membership check</Button><Button variant="outline" className="min-h-12 w-full rounded-xl" onClick={onBackToLogin}><ArrowLeft className="mr-2 h-4 w-4" />Choose another login role</Button></div></div></main>
}

function WorkspaceApp({ selectedSchoolId, selectedSchoolName, requestedRole, demoIdentity, theme, onThemeChange, onChangeSchool, onExitDemo }: { selectedSchoolId: string; selectedSchoolName: string; requestedRole: Role; demoIdentity?: { id: string; email: string } | null; theme: Theme; onThemeChange: (theme: Theme) => void; onChangeSchool: () => void; onExitDemo?: () => void }) {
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
  const [membershipDenied, setMembershipDenied] = useState(false)
  const [isDemoSession, setIsDemoSession] = useState(false)
  const [lastUpdated, setLastUpdated] = useState('')
  const [activeRole, setActiveRole] = useState<Role | ''>('')
  const [profileOpen, setProfileOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [sampleData, setSampleData] = useState(true)
  const [agentResponse, setAgentResponse] = useState<AgentPayload | null>(null)
  const [agentError, setAgentError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [navView, setNavView] = useState<string>('home')

  const effectiveUser = demoIdentity ?? user
  const loadWorkspace = useCallback(async () => {
    if (!effectiveUser) return
    setDataLoading(true)
    setDataError(null)
    setMembershipDenied(false)
    try {
      const openDemoSession = async () => {
        const demoResponse = await fetch('/api/demo-mode', { cache: 'no-store' })
        const demoBody = await parseResponse<{ enabled: boolean }>(demoResponse, '/api/demo-mode')
        if (!demoBody.success || !demoBody.data?.enabled) return false
        const demo = createDemoData(effectiveUser.id, requestedRole)
        const demoMemberships: ProfileMembership[] = requestedRole === 'teacher'
          ? DEMO_CLASSES.map((item) => ({ school_id: item.school_id, school_name: PILOT_SCHOOL_NAME, role: 'teacher', class_id: item.class_id, class_name: item.class_name, class_role: 'teacher' }))
          : [{ school_id: selectedSchoolId, school_name: PILOT_SCHOOL_NAME, role: requestedRole, class_id: requestedRole === 'student' ? 'demo-8a' : null, class_name: requestedRole === 'student' ? 'Class 8A' : null, class_role: requestedRole }]
        setProfileContext({ profile: { id: `demo-profile-${effectiveUser.id}`, user_id: effectiveUser.id, display_name: effectiveUser.email?.split('@')[0] ?? 'Demo User', preferred_name: 'Demo User', is_active: true }, roles: [requestedRole], memberships: demoMemberships, telegram: { linked: false, configured: false } })
        setAssignments(demo.assignments)
        setStudentAssignments(demo.studentAssignments)
        setSubmissions(demo.submissions)
        setFeedback(demo.feedback)
        setActivity(demo.activity)
        setReminders(demo.reminders)
        setActiveRole(requestedRole)
        setIsDemoSession(true)
        setLastUpdated(new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }))
        return true
      }
      if (demoIdentity) { await openDemoSession(); return }
      const profileResponse = await authFetch('/api/profiles')
      const profileBody = await parseResponse<unknown>(profileResponse, '/api/profiles')
      if (profileResponse.status === 404) {
        if (!(await openDemoSession())) setMembershipDenied(true)
        return
      }
      if (!profileResponse.ok || profileBody.success === false) throw new Error(profileBody.error ?? 'Your school membership could not be checked.')
      if (!isProfileContext(profileBody.data)) throw new Error('Your school profile is incomplete. Please retry or contact a coordinator.')
      const context = profileBody.data
      setIsDemoSession(false)
      setProfileContext(context)
      const matchingMembership = context.memberships.some((membership) => membership.school_id === selectedSchoolId && membership.role === requestedRole)
      if (!matchingMembership) {
        if (!(await openDemoSession())) setMembershipDenied(true)
        return
      }
      setActiveRole(requestedRole)
      const paths = ['/api/assignments', '/api/student-assignments', '/api/submissions', '/api/feedback', '/api/activity-events', '/api/reminder-jobs']
      const responses = await Promise.all(paths.map((path) => authFetch(path)))
      const bodies = await Promise.all(responses.map((response, index) => parseResponse<unknown>(response, paths[index])))
      const failed = bodies.find((body) => body.success === false)
      if (failed) throw new Error(failed.error ?? 'Some workspace data could not be loaded.')
      const rawAssignments = Array.isArray(bodies[0].data) ? bodies[0].data as AssignmentRecord[] : []
      const selectedAssignments = rawAssignments.filter((assignment) => assignment.school_id === selectedSchoolId)
      const selectedAssignmentIds = new Set(selectedAssignments.map((assignment) => assignment.id))
      const rawStudentAssignments = Array.isArray(bodies[1].data) ? bodies[1].data as StudentAssignmentRecord[] : []
      const selectedStudentAssignments = rawStudentAssignments.filter((studentAssignment) => selectedAssignmentIds.has(studentAssignment.assignment_id))
      const selectedStudentAssignmentIds = new Set(selectedStudentAssignments.map((studentAssignment) => studentAssignment.id))
      const rawSubmissions = Array.isArray(bodies[2].data) ? bodies[2].data as SubmissionRecord[] : []
      const rawFeedback = Array.isArray(bodies[3].data) ? bodies[3].data as FeedbackRecord[] : []
      const rawActivity = Array.isArray(bodies[4].data) ? bodies[4].data as ActivityRecord[] : []
      const rawReminders = Array.isArray(bodies[5].data) ? bodies[5].data as ReminderRecord[] : []
      setAssignments(selectedAssignments)
      setStudentAssignments(selectedStudentAssignments)
      setSubmissions(rawSubmissions.filter((submission) => selectedStudentAssignmentIds.has(submission.student_assignment_id)))
      setFeedback(rawFeedback.filter((item) => selectedStudentAssignmentIds.has(item.student_assignment_id)))
      setActivity(rawActivity.filter((event) => !event.school_id || event.school_id === selectedSchoolId))
      setReminders(rawReminders.filter((reminder) => reminder.school_id === selectedSchoolId || selectedStudentAssignmentIds.has(reminder.student_assignment_id)))
      setLastUpdated(new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Workspace data could not be loaded.'
      setDataError(message)
      toast.error(message)
    } finally {
      setDataLoading(false)
    }
  }, [authFetch, demoIdentity, effectiveUser, requestedRole, selectedSchoolId])

  useEffect(() => {
    if (isLoading || !effectiveUser) return
    void loadWorkspace()
  }, [effectiveUser, isLoading, loadWorkspace])

  const roleOptions = useMemo<Role[]>(() => {
    const roles = profileContext?.memberships.filter((membership) => membership.school_id === selectedSchoolId).map((membership) => membership.role) ?? []
    return Array.from(new Set(roles.filter((role): role is Role => role === 'teacher' || role === 'student' || role === 'coordinator')))
  }, [profileContext, selectedSchoolId])

  const teacherClasses = useMemo<AuthorizedClass[]>(() => {
    const seen = new Set<string>()
    const classes: AuthorizedClass[] = []
    for (const membership of profileContext?.memberships ?? []) {
      if (membership.school_id !== selectedSchoolId || membership.class_role !== 'teacher' || !membership.class_id || !membership.class_name || seen.has(membership.class_id)) continue
      seen.add(membership.class_id)
      classes.push({ school_id: membership.school_id, class_id: membership.class_id, class_name: membership.class_name, class_role: membership.class_role })
    }
    return classes.sort((left, right) => left.class_name.localeCompare(right.class_name))
  }, [profileContext, selectedSchoolId])

  useEffect(() => {
    if (roleOptions.length > 0 && !roleOptions.includes(activeRole as Role)) setActiveRole(roleOptions[0])
  }, [activeRole, roleOptions])

  useEffect(() => {
    const defaultNav = activeRole === 'student' ? 'home' : activeRole === 'coordinator' ? 'health' : 'home'
    setNavView(defaultNav)
  }, [activeRole])

  const apiRequest = useCallback(async (path: string, init?: RequestInit, successMessage?: string) => {
    if (isDemoSession) {
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, any> : {}
      const now = new Date().toISOString()
      if (path.startsWith('/api/student-assignments/') && init?.method === 'PATCH') {
        const id = path.split('/').pop()
        setStudentAssignments((rows) => rows.map((row) => row.id === id ? { ...row, status: String(body.status), progress_percent: Number(body.progress_percent ?? row.progress_percent), progress_note: body.progress_note ?? null, blocker_category: body.blocker_category ?? null, blocker_summary: body.blocker_summary ?? null, acknowledged_at: body.status === 'Acknowledged' ? now : row.acknowledged_at, last_progress_at: ['In Progress', 'Blocked'].includes(String(body.status)) ? now : row.last_progress_at } : row))
      } else if (path === '/api/submissions' && init?.method === 'POST') {
        const row = studentAssignments.find((item) => item.id === body.student_assignment_id)
        const submission: SubmissionRecord = { id: `demo-submission-${Date.now()}`, student_assignment_id: String(body.student_assignment_id), student_user_id: user?.id ?? 'demo-user', version: submissions.filter((item) => item.student_assignment_id === body.student_assignment_id).length + 1, response_text: String(body.response_text ?? ''), attachments: Array.isArray(body.attachments) ? body.attachments : [], submitted_at: now, student_name: 'Demo Student', assignment_title: row?.assignment_title }
        setSubmissions((rows) => [submission, ...rows])
        setStudentAssignments((rows) => rows.map((item) => item.id === body.student_assignment_id ? { ...item, status: 'Submitted', progress_percent: 100, submitted_at: now } : item))
      } else if (path === '/api/assignments' && init?.method === 'POST') {
        const assignment: AssignmentRecord = { id: `demo-assignment-${Date.now()}`, school_id: PILOT_SCHOOL_ID, class_id: String(body.class_id), class_name: DEMO_CLASSES.find((item) => item.class_id === body.class_id)?.class_name ?? 'Demo class', title: String(body.title), instructions: String(body.instructions), due_at: String(body.due_at), timezone: 'Asia/Kolkata', status: String(body.status ?? 'Published'), version: 1, student_count: 3, review_count: 0, created_by: user?.id ?? 'demo-teacher' }
        setAssignments((rows) => [assignment, ...rows])
      } else if (path === '/api/feedback' && init?.method === 'POST') {
        const item: FeedbackRecord = { id: `demo-feedback-${Date.now()}`, submission_id: String(body.submission_id), student_assignment_id: String(body.student_assignment_id), author_user_id: user?.id ?? 'demo-teacher', disposition: String(body.disposition), feedback_text: String(body.feedback_text), created_at: now }
        setFeedback((rows) => [item, ...rows])
        setStudentAssignments((rows) => rows.map((row) => row.id === body.student_assignment_id ? { ...row, status: String(body.disposition), completed_at: body.disposition === 'Completed' ? now : row.completed_at } : row))
      } else if (path === '/api/reminder-jobs' && init?.method === 'POST') {
        setReminders((rows) => [{ id: `demo-reminder-${Date.now()}`, school_id: PILOT_SCHOOL_ID, student_assignment_id: String(body.student_assignment_id), reminder_type: String(body.reminder_type ?? 'manual'), status: 'scheduled', planned_at: now, attempts: 0, last_error: null, idempotency_key: `demo-${Date.now()}` }, ...rows])
      }
      if (successMessage) toast.success(successMessage)
      return { success: true, data: { demo: true } }
    }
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
  }, [authFetch, isDemoSession, studentAssignments, submissions, user])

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
      const payload = response.response as AgentPayload | undefined
      if (!payload || payload.status !== 'success' || !payload.result || !payload.metadata) {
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

  const backToRoleLogin = useCallback(async () => {
    await logout()
  }, [logout])

  const leaveSchool = useCallback(async () => {
    if (isDemoSession && onExitDemo) { onExitDemo(); return }
    try { await logout() } finally { onChangeSchool() }
  }, [isDemoSession, logout, onChangeSchool, onExitDemo])

  if (isLoading || dataLoading) return <WorkspaceLoading />
  if (membershipDenied) return <AccessDeniedState schoolName={selectedSchoolName} selectedRole={requestedRole} onBackToLogin={() => void backToRoleLogin()} />
  if (!profileContext) return <AccessProblemState message={dataError ?? 'No verified profile was returned for this account.'} onRetry={() => void loadWorkspace()} onBackToLogin={() => void backToRoleLogin()} />
  if (roleOptions.length === 0) return <AccessDeniedState schoolName={selectedSchoolName} selectedRole={requestedRole} onBackToLogin={() => void backToRoleLogin()} />

  const resolvedRole = roleOptions.includes(activeRole as Role) ? activeRole as Role : roleOptions[0]
  const displayName = profileContext.profile.preferred_name ?? profileContext.profile.display_name ?? effectiveUser?.email?.split('@')[0] ?? 'Learner'
  const selectedMembership = profileContext.memberships.find((membership) => membership.school_id === selectedSchoolId)
  const schoolName = selectedMembership?.school_name ?? selectedSchoolName
  const selectedTeacherClass = teacherClasses.find((item) => item.class_id === navView) ?? teacherClasses[0]
  const unreadCount = reminders.filter((item) => item.status === 'scheduled' || item.status === 'pending').length
  const roleLabel = resolvedRole === 'coordinator' ? 'School health' : resolvedRole === 'student' ? 'My learning' : 'Classroom Companion'
  const roleNavItems: Array<{ key: string; label: string; icon: ComponentType<{ className?: string }> }> = resolvedRole === 'teacher'
    ? [{ key: 'home', label: 'Home', icon: House }, { key: 'assignments', label: 'Assignments', icon: ClipboardList }, { key: 'attention', label: 'Attention', icon: TriangleAlert }, { key: 'review', label: 'Review', icon: ClipboardCheck }]
    : resolvedRole === 'student'
      ? [{ key: 'home', label: 'Home', icon: House }, { key: 'pending', label: 'Pending', icon: CircleUserRound }, { key: 'active', label: 'Active', icon: PlayCircle }, { key: 'completed', label: 'Completed', icon: Check }]
      : [{ key: 'health', label: 'Health', icon: LayoutDashboard }, { key: 'classes', label: 'Classes', icon: UsersRound }, { key: 'attention', label: 'Attention', icon: TriangleAlert }, { key: 'activity', label: 'Activity', icon: Activity }]

  return (
    <main className="min-h-screen overflow-x-hidden bg-background text-foreground antialiased">
      <div className="mx-auto min-h-screen w-full max-w-6xl px-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] sm:px-6 lg:px-10">
        <header className="sticky top-0 z-30 -mx-4 border-b border-border/70 bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10"><div className="mx-auto flex min-h-12 max-w-6xl items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm"><BookOpenCheck className="h-4 w-4" /></div><div className="min-w-0"><p className="truncate text-sm font-semibold">{roleLabel}</p><p className="truncate text-xs text-muted-foreground">{resolvedRole === 'teacher' ? (selectedTeacherClass?.class_name ?? 'No class selected') : schoolName}</p></div></div><div className="flex shrink-0 items-center gap-1.5"><div className="hidden items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1.5 md:flex"><span className={`h-2 w-2 rounded-full ${activeAgentId ? 'animate-pulse bg-primary' : 'bg-emerald-500'}`} /><span className="text-[11px] text-muted-foreground">Classroom Language Assistant · {activeAgentId ? 'working' : 'ready'}</span></div><Button variant="ghost" size="icon" className="relative h-10 w-10 rounded-xl" aria-label="Notifications" onClick={() => setNotificationsOpen(true)}><Bell className="h-4 w-4" />{unreadCount > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] text-primary-foreground">{unreadCount}</span>}</Button><Button variant="outline" size="icon" className="h-10 w-10 rounded-xl" aria-label="Open profile" onClick={() => setProfileOpen(true)}><CircleUserRound className="h-4 w-4" /></Button></div></div></header>
        <section className="pt-5 sm:pt-8">{isDemoSession && <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="text-sm font-semibold">Prototype demo session</p><p className="mt-1 text-xs leading-5">Fictional sample records only. Changes stay in this browser session and are not saved to Greenfield school data. Production access remains membership-gated.</p></div></div>}<div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">{schoolName} · {PILOT_SCHOOL_LOCATION}</p><p className="mt-1 text-xs text-muted-foreground">{displayName} · {resolvedRole} · {isDemoSession ? 'Prototype demo' : lastUpdated ? `Updated ${lastUpdated} IST` : 'Verified pilot workspace'}</p></div><div className="flex items-center gap-2 rounded-full border border-border bg-card px-2.5 py-1.5"><span className="text-xs font-medium">Sample Data</span><Switch checked={sampleData} onCheckedChange={setSampleData} aria-label="Sample Data" /></div></div><div className="mb-4 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-[11px] text-muted-foreground"><span className={`h-2 w-2 shrink-0 rounded-full ${activeAgentId ? 'animate-pulse bg-primary' : 'bg-emerald-500'}`} /><span className="truncate"><span className="font-medium text-foreground">Classroom Language Assistant</span> · assignment, progress, activity, and reminder guidance · {activeAgentId ? 'working' : 'ready'}</span></div>{dataError && <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-sm"><div><p className="font-medium text-destructive">Workspace needs attention</p><p className="mt-1 text-muted-foreground">{dataError} Sample content is paused until the API responds successfully.</p></div><Button variant="outline" size="sm" className="shrink-0" onClick={() => void loadWorkspace()}>Retry</Button></div>}
          {resolvedRole === 'student' ? <StudentWorkspace assignments={assignments} studentAssignments={studentAssignments} submissions={submissions} feedback={feedback} studentUserId={profileContext.profile.user_id} sampleData={sampleData && !dataError} navigationTarget={navView as StudentNav} onNavigationChange={(view) => setNavView(view)} onRequest={apiRequest} onRefresh={() => { if (!isDemoSession) void loadWorkspace() }} onProgressAssist={(message) => runAgent('progress_interpretation', message)} agentResponse={agentResponse ? <AgentResponsePanel payload={agentResponse} /> : null} agentError={agentError} activeAgentId={activeAgentId} /> : resolvedRole === 'coordinator' ? <CoordinatorWorkspace assignments={assignments} studentAssignments={studentAssignments} activity={activity} profileContext={profileContext} sampleData={sampleData && !dataError} navigationTarget={navView as CoordinatorNav} onNavigationChange={(view) => setNavView(view)} onRefresh={() => { if (!isDemoSession) void loadWorkspace() }} /> : <TeacherWorkspace assignments={assignments} studentAssignments={studentAssignments} submissions={submissions} feedback={feedback} reminders={reminders} activity={activity} teacherClasses={teacherClasses} sampleData={sampleData && !dataError} navigationTarget={navView as TeacherNav} onNavigationChange={(view) => setNavView(view)} onRequest={apiRequest} onRefresh={() => { if (!isDemoSession) void loadWorkspace() }} onAssignmentAssist={(message) => runAgent('assignment_interpretation', message)} onSummaryAssist={(message) => runAgent('activity_summary', message)} onReminderAssist={(message) => runAgent('reminder_wording', message)} agentResponse={agentResponse ? <AgentResponsePanel payload={agentResponse} /> : null} agentError={agentError} activeAgentId={activeAgentId} />}
        </section>
        <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[env(safe-area-inset-bottom)] sm:px-6 lg:static lg:mt-10 lg:px-0"><div className="mx-auto max-w-6xl rounded-2xl border border-border bg-card/95 p-1.5 shadow-lg shadow-primary/5 backdrop-blur lg:rounded-xl"><nav className="flex items-center justify-between gap-1" aria-label={`${resolvedRole} workspace navigation`}>{roleNavItems.map((item) => { const Icon = item.icon; const active = navView === item.key; return <Button key={item.key} variant={active ? 'secondary' : 'ghost'} className={`min-h-12 flex-1 rounded-xl px-1 text-[10px] ${active ? 'text-primary' : 'text-muted-foreground'}`} onClick={() => setNavView(item.key)}><Icon className="mb-0.5 mr-1 h-4 w-4" />{item.label}</Button> })}</nav></div></div>
      </div>
      {notificationsOpen && <div className="fixed inset-0 z-50 flex items-end bg-foreground/20 p-3 sm:items-center sm:justify-center" onClick={() => setNotificationsOpen(false)}><section className="w-full max-w-md rounded-3xl border border-border bg-card p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Notifications</p><h2 className="mt-1 text-xl font-semibold">Reminder queue</h2><p className="mt-1 text-sm text-muted-foreground">Server-scheduled reminders for this verified school.</p></div><Button variant="ghost" size="icon" className="h-10 w-10 rounded-xl" onClick={() => setNotificationsOpen(false)} aria-label="Close notifications"><X className="h-4 w-4" /></Button></div><div className="mt-5 space-y-2">{reminders.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-5 text-center"><Bell className="mx-auto h-6 w-6 text-primary" /><p className="mt-2 text-sm font-medium">No scheduled reminders</p><p className="mt-1 text-xs leading-5 text-muted-foreground">New eligible reminders will appear here after the server evaluates quiet hours and activity.</p></div> : reminders.slice(0, 6).map((reminder) => <div key={reminder.id} className="rounded-2xl border border-border bg-muted/30 p-3"><div className="flex items-center justify-between gap-3"><p className="text-sm font-medium capitalize">{reminder.reminder_type.replaceAll('_', ' ')} reminder</p><Badge variant="outline">{reminder.status}</Badge></div><p className="mt-1 text-xs leading-5 text-muted-foreground">Planned {reminder.planned_at} · {reminder.attempts} attempt{reminder.attempts === 1 ? '' : 's'}</p>{reminder.last_error && <p className="mt-2 text-xs text-destructive">{reminder.last_error}</p>}</div>)}</div><Button variant="outline" className="mt-4 min-h-11 w-full rounded-xl" onClick={() => { setNotificationsOpen(false); void loadWorkspace() }}>Refresh queue</Button></section></div>}
      {profileOpen && <div className="fixed inset-0 z-50 flex items-end bg-foreground/20 p-3 sm:items-center sm:justify-center" onClick={() => setProfileOpen(false)}><section className="w-full max-w-md rounded-3xl border border-border bg-card p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-muted sm:hidden" /><div className="flex items-start justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Profile & safety</p><h2 className="mt-1 text-xl font-semibold">{displayName}</h2><p className="mt-1 text-sm text-muted-foreground">{effectiveUser?.email ?? 'Prototype demo account'}</p></div><Button variant="ghost" size="icon" className="h-10 w-10 rounded-xl" onClick={() => setProfileOpen(false)} aria-label="Close profile"><X className="h-4 w-4" /></Button></div><div className="mt-5 rounded-2xl border border-border bg-muted/40 p-3"><div className="flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary">{displayName.slice(0, 2).toUpperCase()}</div><div className="min-w-0"><p className="truncate text-sm font-semibold">{schoolName}</p><p className="text-xs text-muted-foreground">{isDemoSession ? `Prototype demo role · ${resolvedRole}` : `Verified active membership · ${resolvedRole}`}</p></div></div><Badge className={isDemoSession ? 'bg-amber-600 text-white hover:bg-amber-600' : 'bg-emerald-600 text-white hover:bg-emerald-600'}>{isDemoSession ? 'Demo' : 'Verified'}</Badge></div></div><div className="mt-4 space-y-1">{roleOptions.map((role) => <Button key={role} variant={role === resolvedRole ? 'secondary' : 'ghost'} className="min-h-12 w-full justify-between rounded-xl px-3" onClick={() => { setActiveRole(role); setProfileOpen(false) }}><span className="flex items-center gap-3"><CircleUserRound className="h-4 w-4 text-primary" />Switch to {role}</span>{role === resolvedRole ? <Check className="h-4 w-4 text-primary" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}</Button>)}</div><div className="mt-4 divide-y divide-border rounded-2xl border border-border"><div className="flex min-h-14 items-center justify-between gap-3 px-3"><span className="flex items-center gap-3 text-sm"><span className="grid h-8 w-8 place-items-center rounded-lg bg-muted">{theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}</span>Appearance</span><div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{theme === 'dark' ? 'Dark' : 'Light'}</span><Switch checked={theme === 'dark'} onCheckedChange={(checked) => onThemeChange(checked ? 'dark' : 'light')} aria-label="Toggle dark mode" /></div></div><div className="flex min-h-14 items-center justify-between gap-3 px-3"><span className="flex items-center gap-3 text-sm"><span className="grid h-8 w-8 place-items-center rounded-lg bg-muted"><Bell className="h-4 w-4" /></span>Telegram account</span><Badge variant="outline" className="text-xs">{profileContext.telegram.linked ? 'Linked' : 'Not configured'}</Badge></div><div className="flex items-center justify-between gap-3 px-3 py-3"><div><p className="text-sm font-medium">Mini App validation</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Signed initData architecture is ready; bot credentials are not configured in this pilot.</p></div><ShieldCheck className="h-4 w-4 shrink-0 text-primary" /></div></div><Button variant="outline" className="mt-4 min-h-12 w-full rounded-xl" onClick={() => setSampleData((value) => !value)}><Sparkles className="mr-2 h-4 w-4" />Sample Data: {sampleData ? 'On' : 'Off'}</Button><Button variant="destructive" className="mt-2 min-h-12 w-full rounded-xl" onClick={() => void leaveSchool()}>{isDemoSession ? 'Exit demo' : 'Sign out securely'}</Button><p className="mt-3 text-center text-[11px] leading-5 text-muted-foreground">On shared devices, sign out before another student signs in.</p></section></div>}
    </main>
  )
}

function ClassroomCompanion() {
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null)
  const [selectedRole, setSelectedRole] = useState<Role>('teacher')
  const [demoIdentity, setDemoIdentity] = useState<{ id: string; email: string } | null>(null)
  const [theme, setTheme] = useState<Theme>('light')

  useEffect(() => {
    const savedTheme = window.localStorage.getItem('theme')
    if (savedTheme === 'dark' || savedTheme === 'light') setTheme(savedTheme)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    window.localStorage.setItem('theme', theme)
  }, [theme])

  const changeTheme = (nextTheme: Theme) => setTheme(nextTheme)
  const changeSchool = () => { setSelectedSchoolId(null); setSelectedRole('teacher'); setDemoIdentity(null) }
  const roleLogin = <AuthScreen schoolName={PILOT_SCHOOL_NAME} selectedRole={selectedRole} onRoleChange={setSelectedRole} onDemoEnter={setDemoIdentity} onBack={changeSchool} theme={theme} onThemeChange={changeTheme} />

  return <>{selectedSchoolId === null ? <SchoolSelection theme={theme} onThemeChange={changeTheme} onSelect={setSelectedSchoolId} /> : demoIdentity ? <WorkspaceApp selectedSchoolId={selectedSchoolId} selectedSchoolName={PILOT_SCHOOL_NAME} requestedRole={selectedRole} demoIdentity={demoIdentity} theme={theme} onThemeChange={changeTheme} onChangeSchool={changeSchool} onExitDemo={() => setDemoIdentity(null)} /> : <ProtectedRoute unauthenticatedFallback={roleLogin}><WorkspaceApp selectedSchoolId={selectedSchoolId} selectedSchoolName={PILOT_SCHOOL_NAME} requestedRole={selectedRole} demoIdentity={null} theme={theme} onThemeChange={changeTheme} onChangeSchool={changeSchool} /></ProtectedRoute>}</>
}

export default function Page() {
  return <AuthProvider><Toaster richColors position="top-center" /><ClassroomCompanion /></AuthProvider>
}

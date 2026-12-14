'use client';
import { operationId, type AdminCreation } from '@/lib/request-key';
import { confirmEnquiry, remember, forget, warning, uncertain } from '@/lib/enquiry-recovery';
import { watchSession } from '@/lib/enquiry-draft';
import Recovery from '../enquiry-recovery';
import { downloadMessage, saveAndRefresh } from './workspace-feedback';
import RequestBrowser from './request-browser';
import { serviceCategories } from '@/lib/catalog';
import React, { useEffect, useRef, useState } from 'react';
import { LayoutDashboard, ClipboardList, FolderKanban, GraduationCap, ReceiptText, LifeBuoy, UserRound, Settings2, LogOut, Plus, CheckCircle2, Clock3, FileText, Download, BookOpen, Search, ChevronLeft, ShieldCheck, ExternalLink, Upload, Layers } from 'lucide-react';
import { SidebarProvider, Sidebar, SidebarHeader, SidebarContent, SidebarFooter, SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Progress } from '@/components/ui/progress'; import { Skeleton } from '@/components/ui/skeleton'; import { Checkbox } from '@/components/ui/checkbox'; import { toast } from 'sonner'; import { Brand } from '../site-nav-brand';
const navigation = [['overview', 'Overview', LayoutDashboard], ['requests', 'Requests & quotes', ClipboardList], ['projects', 'My projects', FolderKanban], ['learning', 'My learning', GraduationCap], ['invoices', 'Invoices & payments', ReceiptText], ['support', 'Support', LifeBuoy], ['profile', 'My profile', UserRound]] as const;
const money = (n: number, c = 'INR') => new Intl.NumberFormat('en', { style: 'currency', currency: c }).format(n / 100);
const day = (d: string) => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set';
const label = (s: string) => s.replaceAll('_', ' ');
function Badge({ value }: { value: string }) { return <span className={'status ' + value}>{label(value)}</span> }
function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) { return <div className="empty-state"><Layers size={32} /><h3>{title}</h3><p>{children}</p>{action}</div> }
function Pick({ value, onChange, options, label: caption, disabled }: { disabled?: boolean; value: string; onChange: (s: string) => void; options: (string | { value: string; label: string })[]; label?: string }) { return <Select disabled={disabled} value={value || undefined} onValueChange={onChange}><SelectTrigger className="form-select" aria-label={caption || 'Choose an option'}><SelectValue placeholder="Choose an option" /></SelectTrigger><SelectContent>{options.map(o => typeof o === 'string' ? <SelectItem value={o} key={o}>{label(o)}</SelectItem> : <SelectItem value={o.value} key={o.value}>{o.label}</SelectItem>)}</SelectContent></Select> }
type Field = { key: string; label: string; type?: string; options?: any[]; required?: boolean; max?: number; help?: string };
function EditForm({ fields, initial, onSubmit, submit = 'Save changes', busy = false }: { fields: Field[]; initial?: any; onSubmit: (v: any) => Promise<any>; submit?: string; busy?: boolean }) { const [v, setV] = useState<any>(initial || {}); const [err, setErr] = useState(''); const [saving, setSaving] = useState(false); return <form className="edit-form" onSubmit={async e => { e.preventDefault(); setErr(''); setSaving(true); try { await onSubmit(v) } catch (e: any) { setErr(e.message) } finally { setSaving(false) } }}>{fields.map(f => <div className="field" key={f.key}>{f.type !== 'checkbox' && <label htmlFor={'field-' + f.key}>{f.label}{f.required !== false && <span> *</span>}</label>}{f.type === 'select' ? <Pick disabled={saving && !!initial?.lockWhileSaving} value={v[f.key] || ''} onChange={s => setV({ ...v, [f.key]: s })} options={f.options || []} label={f.label} /> : f.type === 'textarea' ? <textarea readOnly={saving && !!initial?.lockWhileSaving} id={'field-' + f.key} value={v[f.key] || ''} required={f.required !== false} maxLength={f.max || 5000} rows={5} onChange={e => setV({ ...v, [f.key]: e.target.value })} /> : f.type === 'checkbox' ? <label className="check-label"><Checkbox disabled={saving && !!initial?.lockWhileSaving} checked={!!v[f.key]} onCheckedChange={s => setV({ ...v, [f.key]: s === true })} />{f.label}</label> : <input readOnly={saving && !!initial?.lockWhileSaving} id={'field-' + f.key} type={f.type || 'text'} value={v[f.key] ?? ''} required={f.required !== false} maxLength={f.max || 200} min={f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? '0.01' : undefined} onChange={e => setV({ ...v, [f.key]: e.target.value })} />} {f.help && <small className="muted">{f.help}</small>}</div>)}{err && <p className="form-error" role="alert">{err}</p>}<button disabled={saving || busy} className="btn dark" type="submit">{saving ? 'Saving…' : submit}</button></form> }
const f = (key: string, label: string, type = 'text', extra: any = {}): Field => ({ key, label, type, ...extra });
type Versioned = { id: string; revision: number };
type CatalogueItem = 'service' | 'course' | 'lesson';
type Change = CatalogueItem | 'starterCourse' | 'enroll' | 'quote' | 'quoteDecision' | 'reviewRequest' | 'project' | 'userRole' | 'profile';
type Summary = { user: { id: string } };
export function createWorkspace(effects: {
    unavailable?: () => void;
    load: () => Promise<Summary>;
    apply: (data: Summary) => void;
    changed: () => void;
    error: (message: string) => void;
    saved: (key: string, refreshFailed: boolean, outcome?: string) => void;
    lessonsChanged?: () => void;
}) {
    let account: string | undefined;
    let active: string | undefined;
    let inlinePending = false;
    let revision = 0;
    let mounted = true;

    function stop() {
        mounted = false;
        active = undefined;
        revision++;
    }

    // Order every summary read, including those triggered by unrelated mutations.
    async function refresh(key?: string, initial = false) {
        if (!mounted || (key && active !== key)) return;
        const read = ++revision;
        const current = () => mounted && read === revision && (!key || active === key);
        try {
            const data = await effects.load();
            if (!current()) return;
            if (account !== undefined && account !== data.user.id) {
                stop();
                effects.changed();
                return;
            }
            account = data.user.id;
            effects.apply(data);
        } catch (error) {
            if (!current()) return;
            if (initial) effects.error(error instanceof Error ? error.message : 'Could not load your workspace.');
            else throw error;
        }
    }

    function open(expectedAccountId: string, send: (payload: unknown) => Promise<Response>, creation?: { action: AdminCreation; parent: string }) {
        const requestKey = crypto.randomUUID();
        active = requestKey;
        let created = 0;
        let unresolved = false;
        const owns = () => mounted && active === requestKey && account === expectedAccountId;
        async function submit(values: Record<string, string>) {
            if (!owns()) throw new Error('Please reopen this request.');
            const result = creation ? await submitAdmin(values, creation) : await submitEnquiry(values);
            if (owns()) {
                if (!creation && !forget(expectedAccountId, requestKey)) effects.unavailable?.();
                let failed = false;
                try { await refresh(requestKey); } catch { failed = true; }
                if (owns()) {
                    active = undefined;
                    effects.saved(requestKey, failed);
                }
            }
            return result;
        }

        async function submitAdmin(values: Record<string, string>, {action, parent}: {action: AdminCreation; parent: string}) {
            const fields = action === 'milestone' ? { projectId: parent, title: values.title, due: values.due } : { id: parent, body: values.body };
            const response = await send({ ...fields, action, expectedAccountId, operationKey: requestKey });
            if (owns() && (response.status === 401 || response.status === 409)) revision++;
            const body = await response.json().catch(() => null) as {ok?: unknown; error?: unknown; id?: unknown} | null;
            if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : 'Save failed. Retry here.');
            if (response.status !== 200 || body?.ok !== true || body.id !== await operationId(expectedAccountId, action, parent, requestKey)) {
                throw new Error('Save unconfirmed. Retry in this form.');
            }
            return {id: body.id};
        }

        async function submitEnquiry(values: Record<string, string>) {
            created ||= Date.now();
            if (!remember(expectedAccountId, requestKey, created)) effects.unavailable?.();
            const previous = unresolved;
            unresolved = true;
            const response = await send({ ...values, action: 'request', expectedAccountId, requestKey });
            // A session or account conflict invalidates reads started under the prior session.
            if (owns() && (response.status === 401 || response.status === 409)) revision++;
            if (owns() && !previous && [400, 401, 403, 413, 429].includes(response.status)) {
                unresolved = false;
                forget(expectedAccountId, requestKey);
            }
            const result = await confirmEnquiry(response, expectedAccountId, requestKey);
            if (!result) throw new Error(uncertain);
            return result;
        }
        let pending: ReturnType<typeof submit> | undefined;
        return {
            requestKey,
            submit(values: Record<string, string>) {
                pending ??= submit(values).finally(() => { pending = undefined; });
                return pending;
            },
        };
    }

    function change(actor: string, action: Change, id: string, expectedRevision: number,
                    send: (payload: unknown) => Promise<Response>) {
        const key = crypto.randomUUID();
        active = key;
        const owns = () => mounted && account === actor && active === key;
        let pending: Promise<void> | undefined;
        async function commit(fields: Record<string, unknown>) {
            if (!owns()) throw new Error('Reopen this form before saving.');
            let response: Response;
            const item = action === 'service' || action === 'course' || action === 'lesson';
            const creating = item && !id;
            const identity = creating ? {operationKey:key} : {id,expectedRevision};
            try { response = await send({...fields, action, ...identity, expectedAccountId: actor}); }
            catch {
                if (!owns()) return;
                throw new Error(creating ? 'Save unconfirmed. Retry in this form.' : 'Save unconfirmed. Refresh and review the latest details before trying again.');
            }
            if (!owns()) return;
            if (response.status === 401 || response.status === 409) revision++;
            const result = await response.json().catch(() => null) as Record<string,unknown> | null;
            if (!owns()) return;
            if (!response.ok) throw new Error(typeof result?.error === 'string' ? result.error : 'Save failed. Review the latest details.');
            const outcome = result?.outcome;
            const parent = action === 'lesson' ? String(fields.courseId) : '';
            const target = creating ? await operationId(actor,action,parent,key) : id;
            if (!owns()) return;
            const advanced = result?.revision === expectedRevision+1;
            const same = result?.revision === expectedRevision;
            let valid: boolean;
            if (item) {
                valid = result?.parent === parent && (creating
                    ? outcome === 'created' && result.revision === 0
                    : (outcome === 'saved' && advanced) || (outcome === 'unchanged' && same));
            } else if (action === 'starterCourse') {
                valid = outcome === 'saved' || outcome === 'unchanged';
            } else if (action === 'enroll') {
                valid = same && result?.amount === fields.amount && result?.currency === fields.currency &&
                    (outcome === 'enrolled' || (outcome === 'invoice' && Number(fields.amount)>0));
            } else {
                valid = result?.expectedRevision === expectedRevision && (
                    (outcome === 'saved' && (advanced || (action === 'profile' && same))) ||
                    (outcome === 'unchanged' && ['project','quote','userRole'].includes(action) && same) ||
                    (outcome === 'confirmed' && action === 'quoteDecision' && advanced));
            }
            if (response.status !== 200 || result?.ok !== true || result.action !== action || result.id !== target ||
                (action === 'quoteDecision' && result.decision !== fields.decision) ||
                result.account !== actor || !valid) {
                throw new Error(creating ? 'Save unconfirmed. Retry in this form.' : 'Save unconfirmed. Refresh and check the record before trying again.');
            }
            let failed = false;
            try { await refresh(key); } catch { failed = true; }
            if (owns()) {
                active = undefined;
                if (action === 'lesson' || action === 'starterCourse') effects.lessonsChanged?.();
                effects.saved(key, failed, String(outcome));
            }
        }
        return {
            key, owns,
            submit(fields: Record<string, unknown>) {
                pending ??= commit(fields).finally(() => { pending = undefined; });
                return pending;
            },
        };
    }

    return {
        change, open, refresh, stop,
        beginInline() {
            if (inlinePending) return false;
            inlinePending = true;
            return true;
        },
        endInline() { inlinePending = false; },
        dismiss() { active = undefined; },
        start() { mounted = true; return refresh(undefined, true); },
    };
}

function post(payload: unknown) {
    return fetch('/api/platform', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
}
async function api(payload: unknown) { const r = await post(payload); const d: any = await r.json(); if (!r.ok) throw new Error(d.error || 'Request failed.'); return d; }

export default function Portal() {
    const [data, setData] = useState<any>(null), [error, setError] = useState(''), [view, setView] = useState('overview'), [selected, setSelected] = useState(''), [modal, setModal] = useState<any>(null), [query, setQuery] = useState(''), [loadedLessons, setLessons] = useState<any[]>([]), [lessonError, setLessonError] = useState(''), [lessonLoading, setLessonLoading] = useState(false), [busy, setBusy] = useState(false), [adminTab, setAdminTab] = useState('requests');
    const opener = useRef<HTMLButtonElement | null>(null);
    const heading = useRef<HTMLHeadingElement>(null);

    function restoreDialogFocus(event: Event) {
        event.preventDefault();
        const button = opener.current;
        opener.current = null;
        // A successful refresh can replace a row or remove its action entirely.
        const key = button?.dataset.quoteAction;
        const target = button?.isConnected ? button : key
            ? document.querySelector<HTMLButtonElement>(`[data-quote-action="${CSS.escape(key)}"]`)
            : null;
        target?.focus();
        if (!target || document.activeElement !== target) heading.current?.focus();
    }

    const [requestRevision, setRequestRevision] = useState(0);
    const [pendingUpload, setPendingUpload] = useState<{project: string; file: File} | null>(null);
    async function upload(project: string, file: File) {
        if (busy) return;
        setBusy(true);
        setPendingUpload(null);
        try {
            if (file.size > 10 * 1024 * 1024) throw new Error('Maximum file size is 10 MB.');
            const fd = new FormData();
            fd.append('projectId', project);
            fd.append('file', file);
            await withRefresh(async () => {
                const response = await fetch('/api/files', { method: 'POST', body: fd });
                const result = await response.json() as {error?: string};
                if (!response.ok) {
                    if (response.headers.has('Retry-After')) setPendingUpload({project, file});
                    throw new Error(result.error || 'Upload failed.');
                }
            });
            toast.success('File uploaded.');
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Upload failed.');
        } finally { setBusy(false) }
    }
    const [lessonRevision,setLessonRevision] = useState(0);
    const [workspace] = useState(() => createWorkspace({
        unavailable() { toast.warning(warning); },
        async load() {
            const r = await fetch('/api/platform?requests=summary');
            const d = await r.json() as Summary & { error?: string };
            if (!r.ok) throw new Error(d.error || 'Could not load your workspace.');
            return d;
        },
        apply(d) { setData(d); setRequestRevision(n => n + 1); setError(''); },
        changed() { setData(null); setModal(null); location.reload(); },
        error: setError,
        lessonsChanged() { setLessonRevision(n => n+1); },
        saved(key, failed, outcome) {
            setModal((current: typeof modal) => current?.initial?.requestKey === key ? null : current);
            if (outcome === 'unchanged') {
                if (failed) toast.warning('No changes needed. Please refresh your workspace.');
                else toast.success('Already up to date.');
                return;
            }
            if (failed) toast.warning('Saved, but the workspace could not refresh. Please refresh the page shortly.');
            else if (outcome === 'invoice') toast.success('Course invoice ready. Access opens after payment is verified.');
            else if (outcome === 'enrolled') toast.success('You are enrolled.');
            else toast.success('Changes saved.');
        },
    }));
    useEffect(() => { const p = new URLSearchParams(location.search); const v = p.get('view'); if (v && [...navigation.map(n => n[0]), 'admin'].includes(v as any)) setView(v); if (p.get('course')) setSelected(p.get('course')!);
        void workspace.start();
        return workspace.stop;
    }, [workspace]);
    useEffect(() => {
        if (data?.user.id) return watchSession(data.user.id, () => {
            workspace.stop();
            setData(null);
            setModal(null);
            setError('Your session changed. Refresh to continue.');
        });
    }, [data?.user.id, workspace]);
    function withRefresh<T>(submit: () => Promise<T>) {
        return saveAndRefresh(submit, workspace.refresh, message => toast.warning(message));
    }
    async function save(payload: unknown) {
        const result = await withRefresh(() => api(payload));
        setModal((current: typeof modal) => current?.initial?.requestKey ? current : null);
        toast.success(result.message || 'Changes saved.');
        return result;
    }
    async function act(payload: any) { if (busy) return; setBusy(true); try { await save(payload) } catch (e: any) { toast.error(e.message) } finally { setBusy(false) } }
    function go(v: string, id = '') { setView(v); setSelected(id); setQuery(''); history.replaceState(null, '', '/portal?view=' + v + (id ? '&course=' + encodeURIComponent(id) : '')); window.scrollTo(0, 0); }
    const lessons = loadedLessons.filter(l => l.course_id === selected);
    const learner = data?.user.id;
    const canRead = view === 'learning' && !!selected && !!learner && (data.user.role === 'admin' ||
        data.enrollments.some((e: {course_id:string; user_id:string}) => e.course_id === selected && e.user_id === learner));
    useEffect(() => {
        if (!canRead) return;
        let current = true;
        async function read() {
            setLessonLoading(true); setLessonError(''); setLessons([]);
            try {
                const body = await api({action:'lessons',id:selected});
                if (!Array.isArray(body.lessons)) throw new Error('Could not load lessons.');
                if (current) setLessons(body.lessons);
            } catch (error) {
                if (current) setLessonError(error instanceof Error ? error.message : 'Could not load lessons.');
            } finally { if (current) setLessonLoading(false); }
        }
        void read();
        return () => { current = false; };
    }, [selected, learner, canRead, lessonRevision]);
    const isAdmin = data?.user.role === 'admin';
    const showForm = (title: string, description: string, fields: Field[], initial: any, onSubmit: (v: any) => Promise<any>, submit?: string) => {
        if (!initial?.requestKey) workspace.dismiss();
        setModal({ title, description, fields, initial, onSubmit, submit });
    };
    function adminForm(action: AdminCreation, parent: string, title: string, description: string, fields: Field[], submit?: string) {
        const intent = workspace.open(data.user.id, post, { action, parent });
        showForm(title, description + ' Retry here if unsure. Reopening starts a new save.', fields, {requestKey: intent.requestKey, lockWhileSaving: true}, intent.submit, submit);
    }
    function replyForm(ticket: {id: string; subject: string}) {
        const fields = [f('body', 'Message', 'textarea')];
        if (isAdmin) adminForm('reply', ticket.id, 'Reply to ticket', ticket.subject, fields, 'Send reply');
        else showForm('Reply to ticket', ticket.subject, fields, {}, v => save({ action: 'reply', id: ticket.id, ...v }), 'Send reply');
    }
    function requestForm(service?: string) {
        const intent = workspace.open(data.user.id, post);
        const opts = data.services.filter((s: any) => s.active).map((s: any) => ({ value: s.id, label: s.title }));
        showForm('Start something meaningful', 'Retry here to reuse this request. Starting a new one after an uncertain result may create another enquiry.', [f('service', 'Service', 'select', { options: opts }), f('title', 'Project title'), f('description', 'What would you like to achieve?', 'textarea', { max: 5000 }), f('budget', 'Budget or timeline (optional)', 'text', { required: false })], {
            service: service || opts[0]?.value, requestKey: intent.requestKey,
        }, intent.submit, 'Submit request');
    }
    const matching = (rows: any[]) => rows.filter(r => JSON.stringify(r).toLowerCase().includes(query.toLowerCase()));
    async function inlineChange(action: 'reviewRequest' | 'userRole' | 'profile' | 'enroll' | 'starterCourse', row: Versioned | {id:string; role_revision:number}, fields: Record<string,unknown>) {
        if (!workspace.beginInline()) { toast.warning('Please wait for the pending change.'); return; }
        const intent = workspace.change(data.user.id, action, row.id,
            'role_revision' in row ? row.role_revision : row.revision, post);
        try { await intent.submit(fields); }
        catch (error) {
            if (!intent.owns()) return;
            if (action === 'profile') throw error;
            toast.error(error instanceof Error ? error.message : 'Save failed.');
        } finally { workspace.endInline(); }
    }
    function decisionForm(row: Versioned, decision: 'accepted' | 'declined', title: string, description: string) {
        const intent = workspace.change(data.user.id,'quoteDecision',row.id,row.revision,post);
        setModal({title, description, initial:{requestKey:intent.key}, confirm:async () => {
            if (!intent.owns()) return;
            if (!workspace.beginInline()) { toast.warning('Please wait for the pending change.'); return; }
            const pending = (saving: boolean) => setModal((current: typeof modal) =>
                current?.initial?.requestKey === intent.key ? {...current,saving} : current);
            pending(true);
            try { await intent.submit({decision}); }
            catch (error) {
                if (intent.owns()) toast.error(error instanceof Error ? error.message : 'Could not confirm decision.');
            } finally { workspace.endInline(); pending(false); }
        }});
    }
    function changeForm(action: 'quote' | 'project', row: Versioned, title: string, description: string,
                        fields: Field[], initial: Record<string,unknown>, submit?: string) {
        const intent = workspace.change(data.user.id,action,row.id,row.revision,post);
        showForm(title,description,fields,{...initial,requestKey:intent.key,lockWhileSaving:true},v =>
            intent.submit(action === 'quote' ? {amount:Math.round(Number(v.amount)*100),currency:v.currency,quote:v.quote} :
                {status:v.status,due:v.due,notes:v.notes}),submit);
    }
    function quoteForm(r: Versioned & {title:string; amount:number|null; currency:string; quote:string}) { changeForm('quote', r, 'Prepare quotation', r.title, [f('amount', 'Amount', 'number'), f('currency', 'Currency', 'select', { options: ['INR', 'USD', 'EUR', 'GBP'] }), f('quote', 'Scope, deliverables and terms', 'textarea')], { amount: r.amount ? r.amount / 100 : '', currency: r.currency || 'INR', quote: r.quote || '' }, 'Issue quotation'); }
    function catalogueForm(action:CatalogueItem, row:Partial<Versioned>, title:string, description:string,
                           fields:Field[], initial:Record<string,unknown>, courseId?:string) {
        const intent = workspace.change(data.user.id,action,row.id ?? '',row.id ? row.revision ?? NaN : 0,post);
        showForm(title,description + (row.id ? '' : ' Retry here if unsure. Reopening starts a new save.'),fields,
            {...initial,requestKey:intent.key,lockWhileSaving:true}, values => {
                const payload = Object.fromEntries(fields.map(field=>[field.key,values[field.key]]));
                if (action === 'course') payload.amount = Math.round(Number(values.amount)*100);
                if (action === 'lesson') { payload.courseId = courseId; payload.position = Number(values.position); }
                return intent.submit(payload);
            });
    }
    function serviceForm(s: any = {}) { catalogueForm('service', s, s.id ? 'Edit service' : 'Add service', 'Services appear in the public catalogue when active.', [f('title', 'Service name'), f('category', 'Category', 'select', { options: serviceCategories }), f('description', 'Description', 'textarea', { max: 1500 }), f('active', 'Visible in the catalogue', 'checkbox')], { category: 'Research & Insights', active: true, ...s }); }
    function courseForm(c: any = {}) { catalogueForm('course', c, c.id ? 'Edit course' : 'Create a course', 'Create a draft, add lessons, then publish. Prices are entered in major currency units.', [f('title', 'Course title'), f('description', 'Course description', 'textarea', { max: 4000 }), f('category', 'Category', 'select', { options: ['Technology', 'Business', 'Education'] }), f('level', 'Level', 'select', { options: ['Beginner', 'Intermediate', 'Advanced'] }), f('amount', 'Course price (0 for free)', 'number'), f('currency', 'Currency', 'select', { options: ['INR', 'USD', 'EUR', 'GBP'] }), f('published', 'Published in the academy', 'checkbox')], { category: 'Technology', level: 'Beginner', currency: 'INR', ...c, amount: (c.amount || 0) / 100 }); }
    function lessonForm(c: any, l: any = {}) { catalogueForm('lesson', l, l.id ? 'Edit lesson' : 'Add a lesson', 'Use structured paragraphs. Videos can be linked using an HTTPS URL. Lessons lock after learners enrol.', [f('title', 'Lesson title'), f('position', 'Lesson order', 'number'), f('content', 'Lesson content', 'textarea', { max: 20000 }), f('video', 'Video URL (optional)', 'url', { required: false, max: 1500 })], { position: lessons.length + 1, ...l }, c.id); }
    function printDocument(kind: string, r: any) { const win = window.open('', '_blank'); if (!win) { toast.error('Allow pop-ups to open the printable document.'); return; } const esc = (x: any) => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); const cert = kind === 'certificate'; win.document.write('<!doctype html><html><head><title>' + esc(cert ? 'Certificate of completion' : 'Invoice') + '</title><style>body{font-family:Arial,sans-serif;color:#14263b;padding:60px;line-height:1.7}h1{font-size:36px}small{color:#607080}.box{border:2px solid #14263b;padding:45px}button{padding:12px 20px}@media print{button{display:none}}</style></head><body><div class="box"><h2>CureNeed Global</h2><small>TECHNOLOGY · BUSINESS · EDUCATION</small><h1>' + esc(cert ? 'Certificate of completion' : 'Invoice') + '</h1>' + (cert ? '<p>This confirms that</p><h2>' + esc(data.user.name) + '</h2><p>completed all lessons in</p><h2>' + esc(r.title) + '</h2><p>Completed: ' + esc(day(r.completed)) + '</p><p>Certificate: ' + esc(r.certificate) + '</p><small>Course completion record. This is not an accredited qualification.</small>' : '<p>Invoice ID: ' + esc(r.id) + '</p><p>Client: ' + esc(r.client_name) + '</p><p>Date: ' + esc(day(r.created)) + '</p><h2>' + esc(r.description) + '</h2><h2>' + esc(money(r.amount, r.currency)) + '</h2><p>Status: ' + esc(r.status) + '</p><p>Payment reference: ' + esc(r.reference || 'Not recorded') + '</p><small>Contact cureneedglobal@gmail.com for billing queries. No tax registration details have been supplied; this is not a GST tax invoice.</small>') + '</div><p>cureneedglobal@gmail.com · +91 6306927550</p><button onclick="window.print()">Print / Save PDF</button></body></html>'); win.document.close(); }
    function renderRequestList({ rows, adminMode = false }: { rows: any[]; adminMode?: boolean }) { return rows.length ? <div className="stack">{rows.map(r => <article className="surface request-card" key={r.id}><div className="row between"><span className="eyebrow">{r.service}</span><Badge value={r.status} /></div><h3>{r.title}</h3><p className="preserve">{r.description}</p><div className="meta">{adminMode && <span>{r.client_name} · {r.client_email}</span>}<span>{day(r.created)}</span>{r.budget && <span>Budget / timing: {r.budget}</span>}</div>{r.quote && <div className="quote-box"><div className="row between"><strong>Project quotation</strong><strong>{money(r.amount, r.currency)}</strong></div><p className="preserve">{r.quote}</p>{r.status === 'quoted' && r.user_id === data.user.id && <div className="button-row"><button className="btn dark" data-quote-action={`accept-${r.id}`} onClick={() => decisionForm(r, 'accepted', 'Accept this quotation?', 'Accepting creates a project and an unpaid invoice. No money will be charged.')}>Review & accept</button><button className="btn subtle" data-quote-action={`decline-${r.id}`} onClick={() => decisionForm(r, 'declined', 'Decline quotation?', 'This closes the quotation. You can submit a new request with revised requirements.')}>Decline</button></div>}</div>}{adminMode && !['accepted', 'declined', 'cancelled'].includes(r.status) && <div className="button-row"><button className="btn dark" data-quote-action={r.id} onClick={() => quoteForm(r)}>{r.status === 'quoted' ? 'Revise quotation' : 'Prepare quotation'}</button>{r.status === 'new' && <button disabled={busy} className="btn subtle" onClick={() => inlineChange('reviewRequest',r,{})}>Mark under review</button>}</div>}</article>)}</div> : <Empty title="No requests yet" action={<button className="btn dark" onClick={() => requestForm()}>Create your first request</button>}>A clear brief is the first step to a great project.</Empty> }
    function renderProjectList() {
        const p = data.projects.find((p: any) => p.id === selected); if (p) { const ms = data.milestones.filter((m: any) => m.project_id === p.id), fs = data.files.filter((f: any) => f.project_id === p.id); return <><button className="back-link" onClick={() => setSelected('')}><ChevronLeft size={16} />All projects</button><div className="surface panel"><div className="row between"><div><Badge value={p.status} /><h2>{p.title}</h2><p>{p.client_name} · Due {day(p.due)}</p></div>{isAdmin && <button className="btn dark" onClick={() => changeForm('project', p, 'Update project', 'Keep the client informed of delivery status.', [f('status', 'Status', 'select', { options: ['planning', 'in_progress', 'review', 'completed', 'on_hold'] }), f('due', 'Target date', 'date', { required: false }), f('notes', 'Project update', 'textarea', { required: false })], p)}>Edit project</button>}</div>{p.notes && <p className="preserve update-note">{p.notes}</p>}<div className="row between section-label"><h3>Milestones</h3>{isAdmin && <button className="btn subtle" onClick={() => adminForm('milestone', p.id, 'Add milestone', 'Break delivery into clear steps.', [f('title', 'Milestone title'), f('due', 'Target date', 'date', { required: false })])}><Plus size={16} />Add milestone</button>}</div>{ms.length ? ms.map((m: any) => <div className="milestone" key={m.id}><CheckCircle2 className={m.status === 'completed' ? 'green' : 'muted'} /><div><strong>{m.title}</strong><small>Due {day(m.due)}</small></div>{isAdmin ? <Pick label="Milestone status" value={m.status} options={['pending', 'in_progress', 'completed']} onChange={s => act({ action: 'milestoneStatus', id: m.id, status: s })} /> : <Badge value={m.status} />}</div>) : <p className="muted">Milestones will appear once the project plan is defined.</p>}<div className="row between section-label"><h3>Project files</h3><label className="btn subtle upload-label"><Upload size={16} />{busy ? 'Uploading…' : 'Upload file'}<input type="file" hidden disabled={busy} accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip,.docx,.xlsx,.pptx" onChange={e => { const file = e.target.files?.[0]; if (file) void upload(p.id, file); }} /></label>
        {pendingUpload && pendingUpload.project === p.id && <button className="btn subtle" disabled={busy} onClick={() => upload(p.id, pendingUpload.file)}>Retry upload of {pendingUpload.file.name}</button>}</div><p className="small muted">PDF, images, text, CSV, ZIP or Office files. Maximum 10 MB per file.</p>{fs.length ? fs.map((f: any) => <a className="file-row" target="workspace-download" href={'/api/files/' + encodeURIComponent(f.id) + '?target=workspace'} key={f.id}><FileText /><span><strong>{f.name}</strong><small>{Math.ceil(f.size / 1024)} KB · {day(f.created)}</small></span><Download size={18} /></a>) : <p className="muted">Share your first document to keep project materials together.</p>}</div></> }
        return data.projects.length ? <div className="grid2">{matching(data.projects).map((p: any) => { const m = data.milestones.filter((m: any) => m.project_id === p.id); const pct = m.length ? Math.round(m.filter((m: any) => m.status === 'completed').length / m.length * 100) : 0; return <button className="surface project-card" key={p.id} onClick={() => setSelected(p.id)}><div className="row between"><span className="project-icon"><FolderKanban /></span><Badge value={p.status} /></div><h3>{p.title}</h3><p>{isAdmin ? p.client_name : 'Your project workspace'}</p><div className="row between small"><span>Milestones</span><strong>{pct}%</strong></div><Progress value={pct} /><div className="meta">Due {day(p.due)} · {m.length} milestones</div></button> })}</div> : <Empty title="Your next project starts here" action={<button className="btn dark" onClick={() => requestForm()}>Request a quotation</button>}>Accept a quotation to create a project workspace.</Empty>
    }
    function renderLearning() {
        const c = data.courses.find((c: any) => c.id === selected); if (c) { const en = data.enrollments.find((e: any) => e.course_id === c.id && e.user_id === data.user.id); const done = lessons.filter(l => data.progress.some((p: any) => p.lesson_id === l.id)); return <><button className="back-link" onClick={() => setSelected('')}><ChevronLeft size={16} />All courses</button><section className="course-banner"><span className="eyebrow">{c.category} · {c.level}</span><h2>{c.title}</h2><p>{c.description}</p><div className="row between"><span>{c.lesson_count} lessons · {c.amount ? money(c.amount, c.currency) : 'Free course'}</span>{isAdmin && <button className="btn outline-light" onClick={() => courseForm(c)}>Edit course</button>}</div></section>{!en && <div className="surface panel row between"><div><h3>{c.amount ? 'Start your enrolment' : 'Ready to start learning?'}</h3><p>{c.amount ? 'Request an invoice. Access opens after your payment is verified.' : 'Enrol for free to save your progress and earn a completion record.'}</p></div><button disabled={busy || !c.published} className="btn dark" onClick={() => inlineChange('enroll',c,{amount:c.amount,currency:c.currency})}>{c.published ? (c.amount ? 'Request course invoice' : 'Enrol for free') : 'Draft course'}</button></div>}{(en || isAdmin) && <section className="surface panel"><div className="row between"><h3>{isAdmin && !en ? 'Lesson management' : 'Your course lessons'}</h3>{isAdmin && <button className="btn subtle" onClick={() => lessonForm(c)}><Plus size={16} />Add lesson</button>}</div>{en && <div className="course-progress"><div className="row between small"><span>{done.length} of {lessons.length} lessons complete</span><strong>{lessons.length ? Math.round(done.length / lessons.length * 100) : 0}%</strong></div><Progress value={lessons.length ? done.length / lessons.length * 100 : 0} /></div>}{lessonLoading ? <Skeleton className="h-40" /> : lessonError ? <div role="alert" className="error-box">{lessonError}<button onClick={() => setLessonRevision(n=>n+1)}>Retry</button></div> : lessons.length ? lessons.map((l, i) => <details className="lesson" key={l.id} open={i === 0}><summary><span>{String(i + 1).padStart(2, '0')}</span><strong>{l.title}</strong>{done.some(x => x.id === l.id) && <CheckCircle2 className="green" size={18} />}</summary><div className="lesson-body"><p className="preserve">{l.content}</p>{l.video && <a className="btn subtle" href={l.video} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />Open lesson video</a>}<div className="button-row">{en && <button className="btn dark" disabled={busy || done.some(x => x.id === l.id)} onClick={() => act({ action: 'progress', id: l.id })}>{done.some(x => x.id === l.id) ? 'Completed' : 'Mark lesson complete'}</button>}{isAdmin && <button className="btn subtle" onClick={() => lessonForm(c, l)}>Edit lesson</button>}</div></div></details>) : <Empty title="Add the first lesson">Write the course content before publishing.</Empty>}{en?.certificate && <div className="completion"><CheckCircle2 /><div><h3>Course completed. Well done!</h3><p>Your completion certificate is ready.</p></div><button className="btn dark" onClick={() => printDocument('certificate', { ...c, ...en })}><Download size={16} />Certificate</button></div>}</section>}</> }
        return <><div className="notice"><GraduationCap /><div><strong>A little progress, every day.</strong><p>Explore courses or pick up where you left off. Your progress is saved to your account.</p></div></div>{data.courses.length ? <div className="grid3">{matching(data.courses).map((c: any) => { const en = data.enrollments.find((e: any) => e.course_id === c.id && e.user_id === data.user.id); return <article className="surface course-card" key={c.id}><div className={'catalog-art ' + c.category.toLowerCase()}><BookOpen size={38} /><span>{c.level}</span></div><div className="card-body"><div className="row between"><span className="eyebrow">{c.category}</span>{!c.published && <Badge value="draft" />}</div><h3>{c.title}</h3><p>{c.description}</p><div className="card-meta"><span>{c.lesson_count} lessons</span><strong>{en?.certificate ? 'Completed' : en ? 'Enrolled' : c.amount ? money(c.amount, c.currency) : 'Free'}</strong></div><button className="btn dark full" onClick={() => setSelected(c.id)}>{en ? 'Continue learning' : isAdmin ? 'Manage lessons' : 'View course'}</button></div></article> })}</div> : <Empty title="Your learning journey is about to begin" action={isAdmin ? <button className="btn dark" disabled={busy} onClick={() => inlineChange('starterCourse',{id:'digital-project-foundations',revision:0},{})}>Publish free foundation course</button> : <a className="btn dark" href="https://wa.me/916306927550" target="_blank" rel="noopener noreferrer">Ask about training</a>}>Courses will appear when the team publishes them.</Empty>}</>
    }
    function renderInvoiceList() { return data.invoices.length ? <div className="surface panel"><div className="notice small-notice"><ShieldCheck /><p>{data.paymentsEnabled ? 'Pay securely through hosted checkout. Payment status updates only after verification.' : 'Online checkout is not connected yet. Contact the team to arrange payment. Only verified payments appear as paid.'}</p></div><p className="invoice-scroll-help">Scroll sideways for invoice actions.</p><Table scrollLabel="Invoices and actions"><TableHeader><TableRow>{['Invoice', 'Client', 'Amount', 'Status', 'Actions'].map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{matching(data.invoices).map((i: any) => <TableRow key={i.id}><TableCell><strong>{i.description}</strong><small className="block">{day(i.created)}</small></TableCell><TableCell>{i.client_name}</TableCell><TableCell>{money(i.amount, i.currency)}</TableCell><TableCell><Badge value={i.status} />{i.reference && <small className="block">Ref: {i.reference}</small>}</TableCell><TableCell><div className="button-row"><button className="btn compact subtle" onClick={() => printDocument('invoice', i)}><Download size={15} />Invoice</button>{i.status === 'unpaid' && (isAdmin ? <button className="btn compact dark" onClick={() => showForm('Record verified payment', 'Only record funds you have independently confirmed as received. This does not charge the client.', [f('reference', 'Bank / payment reference')], {}, v => save({ action: 'recordPayment', id: i.id, ...v }), 'Confirm received payment')}>Record payment</button> : data.paymentsEnabled ? <button className="btn compact dark" disabled={busy} onClick={async () => { setBusy(true); try { const r = await fetch("/api/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: i.id }) }); const d: any = await r.json(); if (!r.ok) throw new Error(d.error); location.assign(d.url) } catch (e: any) { toast.error(e.message) } finally { setBusy(false) } }}>Pay securely</button> : <a className="btn compact dark" href={'https://wa.me/916306927550?text=' + encodeURIComponent('Hello, I would like to arrange payment for invoice ' + i.id + ' (' + money(i.amount, i.currency) + ').')} target="_blank" rel="noopener noreferrer">Arrange payment</a>)}</div></TableCell></TableRow>)}</TableBody></Table></div> : <Empty title="All your billing, together">Invoices appear after you accept a quotation or request a paid course.</Empty> }
    function renderSupport() { return <><div className="row between section-label"><p>Conversations with the CureNeed team, kept in one place.</p><button className="btn dark" onClick={() => showForm('How can we help?', 'Describe the issue and the outcome you need.', [f('subject', 'Subject'), f('body', 'Message', 'textarea')], {}, v => save({ action: 'ticket', ...v }), 'Create support ticket')}><Plus size={16} />New ticket</button></div>{data.tickets.length ? <div className="stack">{matching(data.tickets).map((t: any) => <details className="surface ticket" key={t.id}><summary><LifeBuoy size={21} /><div><strong>{t.subject}</strong><small>{isAdmin ? t.client_name + ' · ' : ''}{day(t.created)}</small></div><Badge value={t.status} /></summary><div className="ticket-body">{data.replies.filter((r: any) => r.ticket_id === t.id).map((r: any) => <div className={'reply ' + (r.author_role === 'admin' ? 'staff' : '')} key={r.id}><div className="row between"><strong>{r.author}{r.author_role === 'admin' ? ' · Team' : ''}</strong><small>{day(r.created)}</small></div><p className="preserve">{r.body}</p></div>)}<div className="button-row">{t.status === 'open' && <button className="btn dark" onClick={() => replyForm(t)}>Reply</button>}<button disabled={busy} className="btn subtle" onClick={() => act({ action: 'ticketStatus', id: t.id, status: t.status === 'open' ? 'closed' : 'open' })}>{t.status === 'open' ? 'Close ticket' : 'Reopen ticket'}</button></div></div></details>)}</div> : <Empty title="We’re here when you need us">Create a ticket for questions about projects, courses or billing.</Empty>}</> }
    function renderOverview() { const ownEnroll = data.enrollments.filter((e: any) => e.user_id === data.user.id); const stats = [['Active projects', data.projects.filter((p: any) => !['completed', 'on_hold'].includes(p.status)).length, FolderKanban, 'projects'], ['Awaiting quotations', data.requestSummary?.awaiting ?? 0, ClipboardList, 'requests'], ['Enrolled courses', ownEnroll.length, GraduationCap, 'learning'], ['Open support tickets', data.tickets.filter((t: any) => t.status === 'open').length, LifeBuoy, 'support']]; return <><section className="welcome-banner"><div><span className="eyebrow">WORKSPACE / QUICK ACCESS</span>
            <h2>{isAdmin ? 'Manage client enquiries' : data.user.role === 'student' ? 'Continue your learning' : 'Plan your next project'}</h2>
            <p>{isAdmin ? 'Review incoming briefs and prepare quotations.' : data.user.role === 'student' ? 'Open your courses, revisit lessons and track progress.' : 'Send a brief and follow it from quotation to delivery.'}</p>
            <div className="button-row">
                {isAdmin && <button className="btn lime" onClick={() => go('requests')}>Review requests</button>}
                {data.user.role === 'student' && <button className="btn lime" onClick={() => go('learning')}>My learning</button>}
                <button className={isAdmin || data.user.role === 'student' ? 'btn outline-light' : 'btn lime'} onClick={() => requestForm()}>Start a project</button>
            </div></div><div className="welcome-motif"><span>BUILD</span><span>GROW</span><span>LEARN</span></div></section><div className="stats-grid">{stats.map(([title, value, Icon, target]: any) => <button className="surface stat" key={title} onClick={() => go(target)}><div className="row between"><span>{title}</span><Icon size={20} /></div><strong>{value}</strong><small>View details</small></button>)}</div><div className="grid2"><section className="surface panel"><div className="row between"><h3>Recent projects</h3><button className="text-action" onClick={() => go('projects')}>View all</button></div>{data.projects.length ? data.projects.slice(0, 4).map((p: any) => <button className="activity-row" key={p.id} onClick={() => go('projects', p.id)}><FolderKanban /><div><strong>{p.title}</strong><small>Due {day(p.due)}</small></div><Badge value={p.status} /></button>) : <Empty title="Make your first move">Submit a request and your project journey will appear here.</Empty>}</section><section className="surface panel"><div className="row between"><h3>Your attention, please</h3><Clock3 size={18} /></div>{data.requests.filter((r: any) => r.status === 'quoted' && r.user_id === data.user.id).map((r: any) => <button className="activity-row" key={r.id} onClick={() => go('requests')}><ReceiptText /><div><strong>Quotation ready</strong><small>{r.title}</small></div></button>)}{data.invoices.filter((i: any) => i.status === 'unpaid').slice(0, 3).map((i: any) => <button className="activity-row" key={i.id} onClick={() => go('invoices')}><ReceiptText /><div><strong>Invoice awaiting payment</strong><small>{i.description} · {money(i.amount, i.currency)}</small></div></button>)}{!data.invoices.some((i: any) => i.status === 'unpaid') && !data.requests.some((r: any) => r.status === 'quoted' && r.user_id === data.user.id) && <Empty title="You’re up to date">Quotations and invoices that need your attention will appear here.</Empty>}</section></div></> }
    function renderAdmin() { return <><div className="notice"><ShieldCheck /><div><strong>Administration</strong><p>Manage client work, publish learning content and keep payment records accurate.</p></div></div><Tabs value={adminTab} onValueChange={setAdminTab}><TabsList className="admin-tabs">{['requests', 'courses', 'services', 'users', 'activity'].map(x => <TabsTrigger value={x} key={x}>{label(x)}</TabsTrigger>)}</TabsList><TabsContent value="requests"><RequestBrowser revision={requestRevision} adminMode renderRows={rows => renderRequestList({rows, adminMode: true})} /></TabsContent><TabsContent value="courses"><div className="row between section-label"><h3>Course catalogue</h3><div className="button-row">{!data.courses.some((c: any) => c.id === 'digital-project-foundations') && <button className="btn subtle" disabled={busy} onClick={() => inlineChange('starterCourse',{id:'digital-project-foundations',revision:0},{})}>Add free foundation course</button>}<button className="btn dark" onClick={() => courseForm()}><Plus size={16} />Create course</button></div></div><div className="stack">{data.courses.map((c: any) => <div className="surface admin-row" key={c.id}><BookOpen /><div><h3>{c.title}</h3><p>{c.lesson_count} lessons · {c.amount ? money(c.amount, c.currency) : 'Free'}</p></div><Badge value={c.published ? 'published' : 'draft'} /><button className="btn subtle" onClick={() => courseForm(c)}>Edit details</button><button className="btn dark" onClick={() => go('learning', c.id)}>Manage lessons</button></div>)}</div></TabsContent><TabsContent value="services"><div className="row between section-label"><h3>Services</h3><button className="btn dark" onClick={() => serviceForm()}><Plus size={16} />Add service</button></div><div className="grid2">{data.services.map((s: any) => <div className="surface panel" key={s.id}><div className="row between"><span className="eyebrow">{s.category}</span><Badge value={s.active ? 'active' : 'hidden'} /></div><h3>{s.title}</h3><p>{s.description}</p><button className="btn subtle" onClick={() => serviceForm(s)}>Edit service</button></div>)}</div></TabsContent><TabsContent value="users"><div className="surface panel"><h3>Registered accounts</h3><p className="muted">Accounts are created through secure sign-in. Owner permissions are protected.</p><Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Joined</TableHead></TableRow></TableHeader><TableBody>{data.users.map((u: any) => <TableRow key={u.id}><TableCell>{u.name}</TableCell><TableCell>{u.email}</TableCell><TableCell>{u.role === 'admin' ? <Badge value="admin" /> : <Pick value={u.role} options={['client', 'student']} label="Account role" onChange={r => inlineChange('userRole',u,{role:r})} />}</TableCell><TableCell>{day(u.created)}</TableCell></TableRow>)}</TableBody></Table></div></TabsContent><TabsContent value="activity"><div className="surface panel"><h3>Recent administrative activity</h3>{data.audit.length ? data.audit.map((a: any) => <div className="activity-row" key={a.id}><Clock3 size={18} /><div><strong>{a.action}</strong><small>{a.actor || 'Account'} · {day(a.created)}</small></div></div>) : <Empty title="No activity yet">Important workflow changes will be recorded here.</Empty>}</div></TabsContent></Tabs></> }
    const workspaceLabel = !data ? "WORKSPACE" : isAdmin ? 'ADMIN WORKSPACE' : data?.user.role === 'student' ? 'STUDENT WORKSPACE' : 'CLIENT WORKSPACE';
    const title = view === 'admin' ? 'Administration' : navigation.find(n => n[0] === view)?.[1] || 'Overview';
    return <SidebarProvider>
        <iframe hidden name="workspace-download" title="Project file download" onLoad={event => {
            const message = downloadMessage(event.currentTarget.contentDocument);
            if (message) toast.error(<span role="alert">{message}</span>, { duration: 10000 });
        }} />
        <Sidebar className="portal-sidebar"><SidebarHeader><Brand /><div className="workspace-label">{workspaceLabel}</div></SidebarHeader><SidebarContent><SidebarMenu>{navigation.map(([key, title, Icon]) => <SidebarMenuItem key={key}><SidebarMenuButton isActive={view === key} onClick={() => go(key)}><Icon /><span>{isAdmin && key === 'projects' ? 'All projects' : title}</span></SidebarMenuButton></SidebarMenuItem>)}{isAdmin && <SidebarMenuItem><SidebarMenuButton isActive={view === 'admin'} onClick={() => go('admin')}><Settings2 /><span>Administration</span></SidebarMenuButton></SidebarMenuItem>}</SidebarMenu><div className="sidebar-help"><LifeBuoy size={23} /><strong>A little help goes a long way.</strong><a href="https://wa.me/916306927550" target="_blank" rel="noopener noreferrer">Talk to our team</a></div></SidebarContent><SidebarFooter><div className="sidebar-profile"><span className="avatar">{(data?.user.name || 'C').slice(0, 1).toUpperCase()}</span><div><strong>{data?.user.name || 'Your account'}</strong><small>{data?.user.role || 'Signing in'}</small></div><a aria-label="Sign out" href="/logout" target="_top"><LogOut size={18} /></a></div></SidebarFooter></Sidebar><SidebarInset><header className="workspace-top"><div className="row"><SidebarTrigger /><span>CureNeed / <strong>{title}</strong></span></div><a href="/" className="visit-site">Visit website <ExternalLink size={14} /></a></header><main className="workspace-main" onClickCapture={event => {
            if (event.target instanceof Element) opener.current = event.target.closest('button');
        }}><div className="workspace-heading"><div><span className="eyebrow">{workspaceLabel}</span><h1 ref={heading} tabIndex={-1}>{view === 'overview' ? 'Hello, ' + (data?.user.name?.split('@')[0] || 'there') + '.' : title}</h1>{view === 'overview' && <p>Your projects, requests and learning at a glance.</p>}</div>{view === 'requests' && <button className="btn dark" onClick={() => requestForm(new URLSearchParams(location.search).get('service') || undefined)} disabled={!data}><Plus size={18} />New request</button>}</div>{data && !modal && <Recovery key={data.user.id} account={data.user.id} />}{!data && !error ? <div className="stack"><Skeleton className="h-64" /><div className="grid3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-40" />)}</div></div> : error ? <div className="surface error-box" role="alert"><h3>We couldn’t load your workspace.</h3><p>{error}</p><button className="btn dark" onClick={() => workspace.start()}>Try again</button><a className="btn subtle" href="/login">Sign in</a></div> : <>{['projects', 'learning', 'invoices', 'support'].includes(view) && <div className="workspace-search"><label className="search"><Search size={17} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder={'Search ' + title.toLowerCase()} aria-label={'Search ' + title} /></label></div>}{view === 'overview' && renderOverview()}{view === 'requests' && <RequestBrowser revision={requestRevision} adminMode={isAdmin} renderRows={rows => renderRequestList({rows, adminMode: isAdmin})} />} {view === 'projects' && renderProjectList()}{view === 'learning' && renderLearning()}{view === 'invoices' && renderInvoiceList()}{view === 'support' && renderSupport()}{view === 'admin' && (isAdmin ? renderAdmin() : <Empty title="Administrator access required">Your account does not have permission to manage this area.</Empty>)}{view === 'profile' && <div className="surface panel profile-panel"><h3>Your profile</h3><p className="muted">Signed in as {data.user.email}. Your sign-in email is managed by your identity provider.</p><EditForm key={data.user.id + '-' + data.user.role_revision} initial={data.user} fields={[f('name', 'Full name'), f('company', 'Company (optional)', 'text', { required: false }), f('phone', 'Phone (optional)', 'tel', { required: false }), ...(isAdmin ? [] : [f('role', 'Primary account type', 'select', { options: ['client', 'student'] })])]} onSubmit={v => inlineChange('profile',v,{name:v.name,company:v.company,phone:v.phone,role:v.role})} /></div>}</>}</main><footer className="workspace-footer">© 2026 CureNeed Global <a href="mailto:cureneedglobal@gmail.com">Contact support</a></footer></SidebarInset><Dialog open={!!modal} onOpenChange={open => { if (!open) { workspace.dismiss(); setModal(null); } }}><DialogContent className="edit-dialog" onCloseAutoFocus={restoreDialogFocus}><DialogHeader><DialogTitle>{modal?.title}</DialogTitle><DialogDescription>{modal?.description}</DialogDescription></DialogHeader>{modal?.fields && <EditForm key={modal.initial?.requestKey ?? modal.title} fields={modal.fields} initial={modal.initial} onSubmit={modal.onSubmit} submit={modal.submit} />} {modal?.confirm && <div className="button-row"><button className="btn dark" disabled={busy || modal.saving} onClick={modal.confirm}>{busy || modal.saving ? 'Saving…' : 'Confirm'}</button><button className="btn subtle" onClick={() => { workspace.dismiss(); setModal(null); }}>Cancel</button></div>}</DialogContent></Dialog></SidebarProvider>
}

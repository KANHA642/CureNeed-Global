'use client';
import { useEffect, useRef, useState } from 'react';
import { watchSession } from '@/lib/enquiry-draft';
import { watchExpiry, LookupDelay, lookupScope, recoveries, relevantChange, lifetime, warning, type Attempt } from '@/lib/enquiry-recovery';

export default function Recovery({account, current, confirmed, lookupOwner}: {
  account: string; current?: string; lookupOwner?: () => () => boolean; confirmed?: (item: Attempt, id:string, cleared:boolean) => void;
}) {
  const [items, setItems] = useState<Attempt[]>([]);
  const [message, setMessage] = useState('');
  const [found, setFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const checking = useRef<Attempt | null>(null);
  const [scope] = useState(lookupScope);
  useEffect(() => {
    let live = true;
    let timer: number;
    function sync() {
      if (!live) return;
      const {records, available} = recoveries(account);
      const prior = checking.current;
      if (prior && !records.some(a=>a.key===prior.key && a.created===prior.created)) {
        scope.invalidate();
        checking.current = null;
        setBusy(false);
        setMessage('This reminder changed or expired. Check your workspace for confirmation.');
      }
      setItems(records);
      if (!available) setMessage(warning);
      window.clearTimeout(timer);
      if (records.length) timer = window.setTimeout(sync, Math.max(0, Math.min(...records.map(a=>a.created)) + lifetime - Date.now()));
    }
    queueMicrotask(sync);
    function update(event: StorageEvent) {
      const key = checking.current?.key;
      if (relevantChange(event,account,key)) sync();
      else if (key && relevantChange(event,account)) setItems(recoveries(account).records);
    }
    const dispose = watchExpiry(sync);
    window.addEventListener('storage', update);
    const unwatch = lookupOwner ? undefined : watchSession(account, () => { live = false; scope.invalidate(); });
    return () => {
      unwatch?.();
      window.clearTimeout(timer);
      dispose();
      live = false;
      scope.invalidate();
      window.removeEventListener('storage', update);
    };
  }, [account, scope, lookupOwner]);

  async function check(item: Attempt) {
    if (checking.current) return;
    checking.current = item;
    setBusy(true);
    setMessage('');
    setFound(false);
    await scope.check(item, (result, cleared) => {
      checking.current = null;
      setBusy(false);
      if (!result) {
        setMessage('No match yet. Your submission may still be processing. Check again before starting another.');
        return;
      }
      setItems(list => list.filter(entry => entry.key !== item.key));
      confirmed?.(item,result.id,cleared);
      setFound(true);
      setMessage('Your earlier submission was received.' + (cleared ? '' : ' This reminder may appear again.'));
    }, error => {
      checking.current = null;
      setBusy(false);
      setMessage('Could not verify this submission. ' +
        (error instanceof LookupDelay ? error.message : 'Please check again later.'));
    }, lookupOwner?.());
  }

  return <div className={items.length || message ? "surface stack" : undefined}>
    {!!items.length && <p>Check earlier submissions first. A new enquiry may create another request.</p>}
    {items.map(item => <button key={item.key} type="button" className="btn subtle" disabled={busy}
      onClick={() => check(item)}>Check {item.key === current ? 'this' : 'previous'} submission · {new Date(item.created).toLocaleString()}</button>)}
    <div role="status">{message}</div>
    {found && <a className="btn dark" href="/portal?view=requests">View requests</a>}
  </div>;
}

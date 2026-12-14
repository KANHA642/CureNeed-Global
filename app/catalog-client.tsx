'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, BookOpen, Search } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

type Course = {
  id: string; title: string; category: string; level: string; description: string;
  lesson_count: number; amount: number; currency: string;
};

export default function AcademyCatalog() {
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/platform?view=catalog', { signal: controller.signal });
        const data = await response.json() as { courses?: Course[]; error?: string };
        if (!response.ok || !Array.isArray(data.courses)) throw new Error(data.error || 'Courses unavailable.');
        const rows: Course[] = data.courses;
        const initial = new URLSearchParams(location.search).get('category');
        if (initial && rows.some(row => row.category === initial)) setCategory(initial);
        setCourses(rows);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load courses.');
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  const categories = [...new Set(courses?.map(course => course.category))];
  const rows = courses?.filter(course => (!category || category === course.category) &&
    [course.title, course.description, course.category].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  return <main id="main-content" className="section-shell academy">
    <header className="public-page-heading">
      <span className="eyebrow">CURENEED ACADEMY</span>
      <h1>Learn at your pace.<br/><span className="soft-text">Practise as you go.</span></h1>
      <p>Choose a course, work through short lessons and track your progress in My learning. Sign in to enrol and return to your lessons.</p>
    </header>
    <div className="service-tools">
      <div className="category-buttons" role="group" aria-label="Filter courses">
        {['', ...categories].map(c => <button key={c} aria-pressed={category === c}
          onClick={() => setCategory(c)}>{c || 'All courses'}</button>)}
      </div>
      <label className="search"><Search size={17}/><input type="search" aria-label="Search courses"
        placeholder="Find a course" value={query} onChange={e => setQuery(e.target.value)}/></label>
    </div>
    {error ? <div className="surface error-box" role="alert">{error}
      <button className="btn dark" onClick={() => {setError(''); setAttempt(n => n + 1);}}>Retry</button>
    </div> : !rows ? <Skeleton className="h-64 rounded-xl" aria-label="Loading courses"/> :
      rows.length ? <div className="studio-grid">{rows.map(course =>
        <article className="catalog-card" key={course.id}>
          <div className="catalog-art"><BookOpen size={36} aria-hidden/><span>{course.category}</span></div>
          <div className="card-body">
            <span className="eyebrow">{course.level}</span>
            <h2>{course.title}</h2><p>{course.description}</p>
            <div className="card-meta"><span>{course.lesson_count} {course.lesson_count === 1 ? 'lesson' : 'lessons'}</span>
              <strong>{course.amount ? new Intl.NumberFormat('en', {style:'currency',currency:course.currency}).format(course.amount / 100) : 'Free'}</strong>
            </div>
            <a className="btn dark full" href={'/portal?view=learning&course=' + encodeURIComponent(course.id)}>View course <ArrowUpRight size={17}/></a>
          </div>
        </article>
      )}</div> : <div className="catalog-status" role="status">
        {courses?.length ? <><h2>No matching courses</h2><button className="btn dark"
          onClick={() => {setCategory(''); setQuery('');}}>Clear filters</button></> :
          <><h2>New courses are in preparation.</h2><a className="text-link" href="/contact">Ask about training ↗</a></>}
      </div>}
  </main>;
}

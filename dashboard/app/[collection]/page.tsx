import Link from 'next/link';
import { Sidebar } from '@/app/components/sidebar';
import { collections, listCollection, type Collection } from '@/lib/db';
import { ListControls } from '@/app/components/list-controls';
import { isCollectionReadOnly } from '@/lib/editor-schema';
const labels: Record<Collection, string> = { posts: 'Posts', categories: 'Categories', tags: 'Tags', keywords: 'Keywords', places: 'Places' };
const singularLabels: Record<Collection, string> = { posts: 'Post', categories: 'Category', tags: 'Tag', keywords: 'Keyword', places: 'Place' };
export default async function CollectionPage({ params, searchParams }: { params: Promise<{ collection: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { collection: raw } = await params; const query = await searchParams;
  const collection = collections.find((item) => item === raw) as Collection | undefined;
  if (!collection) return <main className="setup-state"><h1>Not found</h1></main>;
  try { const result = await listCollection(collection, { search: query.search, field: query.field, op: query.op, value: query.value, sort: query.sort, dir: query.dir, page: Number(query.page ?? 1) }); const page=Number(query.page??1),sort=query.sort??'publishedAt',dir=query.dir??'desc', columns=(query.columns??'title,publishedAt,content').split(',').filter(Boolean); return <div className="admin-shell"><Sidebar active={collection}/><section className="admin-main"><header className="global-header"><strong>min3rd</strong><span>{labels[collection]}</span></header><main className="collection-page"><ListControls label={labels[collection]} singularLabel={singularLabels[collection]} total={result.total} page={page} sort={sort} dir={dir} columns={columns} canCreate={!isCollectionReadOnly(collection)}/><div className="data-table-wrap"><table><thead><tr>{columns.map(column=><th key={column}>{column}</th>)}</tr></thead><tbody>{result.rows.map((row) => <tr key={row.id}>{columns.map(column=><td key={column}>{column==='title'?<Link href={`/${collection}/${row.id}`}>{row.primary}</Link>:column==='content'?row.preview:column==='publishedAt'?row.secondary:row.id}</td>)}</tr>)}</tbody></table></div></main></section></div>; } catch (error) { return <main className="setup-state"><h1>Test database connection required</h1><p>{error instanceof Error ? error.message : 'Unknown error'}</p></main>; }
}

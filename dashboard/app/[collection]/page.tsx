import { Sidebar } from '@/app/components/sidebar';
import { collections, listCollection, type Collection } from '@/lib/db';
import { ListControls } from '@/app/components/list-controls';
import { CollectionTable } from '@/app/components/collection-table';
import { isCollectionReadOnly } from '@/lib/editor-schema';

const labels: Record<Collection, string> = { posts: 'Posts', tags: 'Tags', keywords: 'Keywords', places: 'Places' };
const singularLabels: Record<Collection, string> = { posts: 'Post', tags: 'Tag', keywords: 'Keyword', places: 'Place' };

export default async function CollectionPage({ params, searchParams }: { params: Promise<{ collection: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { collection: raw } = await params;
  const query = await searchParams;
  const collection = collections.find((item) => item === raw) as Collection | undefined;
  if (!collection)
    return <main className="max-w-2xl p-[clamp(1.5rem,8vw,6rem)]"><h1 className="my-1.5 text-[1.55rem]">Not found</h1></main>;
  try { 
    const result = await listCollection(collection, { search: query.search, field: query.field, op: query.op, value: query.value, sort: query.sort, dir: query.dir, page: Number(query.page ?? 1) }); const page=Number(query.page??1),sort=query.sort??'publishedAt',dir=query.dir??'desc', columns=(query.columns??'title,publishedAt,content').split(',').filter(Boolean); return <div className="grid h-dvh grid-cols-[auto_minmax(0,1fr)] overflow-hidden"><Sidebar active={collection}/><section className="grid min-h-0 min-w-0 grid-rows-[4rem_minmax(0,1fr)]"><header className="z-3 flex h-16 items-center gap-4 border-b border-[#dfe2e5] bg-white/94 px-8 backdrop-blur-xl max-md:px-4"><span className="text-[#71808a]">{labels[collection]}</span></header><main className="flex min-h-0 flex-col gap-0 overflow-hidden p-8 max-md:p-4"><ListControls label={labels[collection]} singularLabel={singularLabels[collection]} total={result.total} page={page} sort={sort} dir={dir} columns={columns} canCreate={!isCollectionReadOnly(collection)}/><CollectionTable key={JSON.stringify(query)} collection={collection} columns={columns} initialRows={result.rows} total={result.total} initialPage={page} query={query}/></main></section></div>; } catch (error) { return <main className="max-w-2xl p-[clamp(1.5rem,8vw,6rem)]"><h1 className="my-1.5 text-[1.55rem]">Test database connection required</h1><p>{error instanceof Error ? error.message : 'Unknown error'}</p></main>; }
}

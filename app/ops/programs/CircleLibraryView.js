import Shell, { opsUser } from '../Shell';
import SiteEditor from '../content/SiteEditor';
import { canEditSite } from '@/lib/ops/nav';

// Programs › Library & pages › Member Library (Dec 2026, once Settings › Website copy › Library items): the member Library in Circle by
// department, one row per item. Beside the Course Library, so both libraries are looked after in one place.
export default async function CircleLibraryView() {
  const user = await opsUser(canEditSite);
  return (
    <Shell user={user} current="programs" eyebrow="Program Design · Library & pages" title="Member Library"
      desc="What members find in the Library in Circle, by department. A change shows in Circle within a few minutes.">
      <SiteEditor only={['libitems']} initial="libitems" base="/ops/programs?view=circle-library&" />
    </Shell>
  );
}

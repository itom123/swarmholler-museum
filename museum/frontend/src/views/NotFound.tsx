import { GlassButton } from '@/components/liquid-glass'
import { navigate } from '@/app/router'
import { SearchEmptyIcon } from '@/ui/icons'
import { Empty, PageHead, Panel } from '@/ui/kit'

export function NotFound() {
  return (
    <>
      <PageHead title="Not found" />
      <Panel><Empty icon={<SearchEmptyIcon className="size-6" />} title="There is no page at this address" action={<GlassButton size="md" onClick={() => navigate('/')}>Search</GlassButton>} /></Panel>
    </>
  )
}

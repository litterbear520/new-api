/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { Link } from '@tanstack/react-router'
import { useEffect } from 'react'

import { GlassButton } from '@/components/liquid-glass/glass-button'
import { useAuthStore } from '@/stores/auth-store'

import { pageFontReady } from '../page-font'
import { useWrapped } from '../use-wrapped'
import { BrandMark } from './brand'
import { NightScene } from './night-scene'
import { PRIMARY, QUIET } from './tint'

import '../wrapped.css'

/**
 * /wrapped: the account's 2026 card pack, once pay-bridge has answered. The
 * page is dark in either theme, so the glass controls on it take their dark
 * look from the `dark` class around it.
 */
export function WrappedPage() {
  useTitle(TITLE)
  // the face of this page's words and of the reward's overlay
  useEffect(() => {
    void pageFontReady()
  }, [])
  return (
    <div className='dark contents'>
      <WrappedBody />
    </div>
  )
}

const TITLE = '2026 年度回顾 · 小熊API'

/**
 * The tab's title while the page is open. The console sets the site's name
 * as the title once its status loads, which may be after this page opened:
 * a change while it is open is put back.
 */
function useTitle(title: string) {
  useEffect(() => {
    const before = document.title
    document.title = title
    const watch = new MutationObserver(() => {
      if (document.title !== title) document.title = title
    })
    watch.observe(document.head, {
      subtree: true,
      childList: true,
      characterData: true,
    })
    return () => {
      watch.disconnect()
      document.title = before
    }
  }, [title])
}

function WrappedBody() {
  const uid = useAuthStore((s) => s.auth.user?.id)
  // here a 401 takes the app's usual way: the session is renewed and the
  // request sent again, or the browser goes to the sign-in page
  const query = useWrapped(uid, true, true)
  const state = query.data
  // a 401 the console's quiet request met before: asked again the usual way
  const unauthorized = !!state?.unauthorized
  const { refetch } = query
  useEffect(() => {
    if (unauthorized) void refetch()
  }, [unauthorized, refetch])
  if (uid && state?.eligible && state.report) {
    return (
      <NightScene
        key={uid}
        uid={uid}
        state={state}
        fetchedAt={query.dataUpdatedAt}
      />
    )
  }
  let words: string | null = null
  if (query.isError) {
    words = '年度回顾暂时打不开'
  } else if (state?.off) {
    // off, or not opened to this account yet: it may open any moment
    words = '2026 年度回顾暂未开放'
  } else if (state && !state.unauthorized && !state.eligible) {
    words = '这个账号没有 2026 年度回顾'
  }
  return (
    <div className='wpw' lang='zh-CN' aria-busy={words === null}>
      <header className='wpw-bar'>
        <Link to='/dashboard' className='wpw-brand'>
          <BrandMark />
          小熊API · 2026
        </Link>
      </header>
      {words && (
        <main className='wpw-msg'>
          <p>{words}</p>
          {query.isError ? (
            <GlassButton
              material='tinted'
              size='lg'
              className={PRIMARY}
              onClick={() => void query.refetch()}
            >
              重试
            </GlassButton>
          ) : (
            <GlassButton asChild material='tinted' size='lg' className={QUIET}>
              <Link to='/dashboard'>回到控制台</Link>
            </GlassButton>
          )}
        </main>
      )}
    </div>
  )
}

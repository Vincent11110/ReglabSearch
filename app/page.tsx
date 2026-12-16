import {notFound} from 'next/navigation'
import {development} from '../lib/guard.mjs'
import Local from './local'
export const dynamic='force-dynamic'
export default function Page(){
  if(process.env.NODE_ENV!=='development')notFound()
  try {development()} catch {notFound()}
  return <Local/>
}

import './style.css'
import type {ReactNode} from 'react'
export const metadata = {title:'TRIP | Reglab Search · Lokale test',robots:{index:false,follow:false}}
export default function Layout({children}:{children:ReactNode}){
  return <html lang="nl"><body>{children}</body></html>
}

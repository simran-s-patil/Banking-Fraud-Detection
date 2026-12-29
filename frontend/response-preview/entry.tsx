import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '../src/index.css'

if (import.meta.env.DEV && import.meta.env.MODE === 'response-preview') {
  const {default: Preview} = await import('../src/response/Preview')
  const client = new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}})
  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={client}><MemoryRouter><Preview /></MemoryRouter></QueryClientProvider>
  )
}

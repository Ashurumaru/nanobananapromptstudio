import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles/fonts.css'
import './styles/generations.css'
import './styles/tokens.css'
import './styles/studio.css'
import './styles/sidebar.css'
import './styles/workspace.css'
import './styles/settings.css'

createRoot(document.getElementById('root')).render(<App />)

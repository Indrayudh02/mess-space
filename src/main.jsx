import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import UpdateBanner from './UpdateBanner.jsx'
import './style.css'

createRoot(document.getElementById('root')).render(<><UpdateBanner /><App /></>)

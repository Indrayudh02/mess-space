import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import UpdateBanner from './UpdateBanner.jsx'
import './style.css'

// keeps a copy of the app on the phone so it opens without internet
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')

createRoot(document.getElementById('root')).render(<><UpdateBanner /><App /></>)

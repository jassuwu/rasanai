/** Takes the title and anything else on top of the picture away. */
export const CLEAN = `(() => { const c = document.createElement('style'); c.textContent = 'vite-error-overlay{display:none!important}'; document.head.append(c); const t = document.querySelector('.title'); if (t) t.style.display = 'none' })()`

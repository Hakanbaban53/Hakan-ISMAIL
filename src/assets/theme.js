(() => {
    try {
        const mode = localStorage.getItem('hi-theme') || 'system';
        if (mode === 'light' || mode === 'dark')
            document.documentElement.dataset.theme = mode;
    }
    catch { /* System theme still works. */ }
})();

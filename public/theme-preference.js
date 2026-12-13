try {
  const theme = localStorage.getItem('medilink-theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // The system preference still applies if storage is unavailable.
}

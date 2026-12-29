export function authTypeForLocation(pathname, search = '') {
  const normalizedPath = String(pathname || '').toLowerCase();
  if (normalizedPath.startsWith('/super-admin')
    || normalizedPath === '/platform-control-portal'
    || normalizedPath.startsWith('/platform-control-portal/')) {
    return 'SUPER_ADMIN';
  }

  if (normalizedPath === '/forgot-password') {
    const accountType = new URLSearchParams(search).get('accountType');
    if (accountType?.toUpperCase() === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  }

  return 'COMPANY_USER';
}

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LOGIN_URL, setToken } from '../api';

const ERROR_MESSAGES: Record<string, string> = {
    oidc_disabled: 'Authelia login not configured on this server',
    oidc_denied: 'Authelia login cancelled',
    oidc_state: 'Authelia login expired',
    oidc_forbidden: 'No access: Authelia account not in the captions or admins group',
    oidc_failed: 'Authelia login failed',
    logged_out: 'Logged out',
};

// Login is Authelia only. With no error to show, this page goes straight to
// Authelia; the OIDC callback comes back here with the admin token in the URL
// fragment (never sent to the server).
export function Login() {
    const navigate = useNavigate();
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const tokenMatch = window.location.hash.match(/token=([^&]+)/);
        if (tokenMatch) {
            window.history.replaceState(null, '', window.location.pathname);
            setToken(decodeURIComponent(tokenMatch[1]));
            navigate('/admin/', { replace: true });
            return;
        }
        const code = new URLSearchParams(window.location.search).get('error');
        if (code) {
            console.warn('[login] error from OIDC callback:', code);
            setError(ERROR_MESSAGES[code] ?? `Login failed: ${code}`);
            window.history.replaceState(null, '', window.location.pathname);
            return;
        }
        window.location.replace(LOGIN_URL);
    }, [navigate]);

    if (error === null) return null;

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900">
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-8 w-full max-w-sm">
                <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Live Captions</h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">Admin Panel</p>
                <p role="alert" className={`text-sm mb-6 ${error === ERROR_MESSAGES.logged_out ? 'text-gray-600 dark:text-gray-300' : 'text-red-600 dark:text-red-400'}`}>{error}</p>
                <a href={LOGIN_URL}
                    className="block w-full text-center bg-blue-600 text-white rounded px-4 py-2 text-sm font-medium hover:bg-blue-700 transition-colors">
                    Log In with Authelia
                </a>
            </div>
        </div>
    );
}

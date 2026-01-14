import { useState, useEffect } from 'react';
import axios from 'axios';
import './App.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

function App() {
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userInfo, setUserInfo] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Check if user is already signed in (from localStorage)
  useEffect(() => {
    const savedUserInfo = localStorage.getItem('userInfo');
    if (savedUserInfo) {
      try {
        const user = JSON.parse(savedUserInfo);
        setUserInfo(user);
        setIsSignedIn(true);
      } catch (err) {
        console.error('Error parsing saved user info:', err);
      }
    }
  }, []);

  const handleGoogleSignIn = async () => {
    try {
      setLoading(true);
      setError(null);

      // Get authorization URL from backend
      const { data } = await axios.get(`${API_BASE_URL}/api/auth/google`);
      
      // Redirect to Google OAuth page
      window.location.href = data.authUrl;
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to initiate Google sign-in');
      console.error('Sign-in error:', err);
      setLoading(false);
    }
  };

  const handleOAuthCallback = async (code) => {
    try {
      setLoading(true);
      setError(null);

      // Send authorization code to backend for token exchange
      const { data } = await axios.post(`${API_BASE_URL}/api/auth/google/callback`, {
        code,
      });

      if (data.success) {
        setIsSignedIn(true);
        setUserInfo(data.user);
        // Save user info to localStorage
        localStorage.setItem('userInfo', JSON.stringify(data.user));
        console.log('Successfully signed in!');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to complete sign-in with Google');
      console.error('OAuth callback error:', err);
    } finally {
      setLoading(false);
    }
  };

  // Handle OAuth callback after redirect
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    
    if (code) {
      handleOAuthCallback(code);
      // Clean up URL
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!isSignedIn) {
      setError('Please sign in with Google first');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // This will be implemented later for calendar functionality
      console.log('Form submitted:', formData);
      // For now, just show success
      alert('Event details saved! (Calendar integration coming soon)');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save event');
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (userInfo?.id) {
        await axios.post(`${API_BASE_URL}/api/auth/signout`, {
          userId: userInfo.id,
        });
      }
      setIsSignedIn(false);
      setUserInfo(null);
      localStorage.removeItem('userInfo');
      setFormData({
        title: '',
        description: '',
        startDate: '',
        startTime: '',
        endDate: '',
        endTime: '',
      });
    } catch (err) {
      console.error('Sign-out error:', err);
      // Still sign out locally even if backend fails
      setIsSignedIn(false);
      setUserInfo(null);
      localStorage.removeItem('userInfo');
    }
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <h1>Google Calendar App</h1>
        {isSignedIn && userInfo && (
          <div className="user-info">
            <span>Signed in as: {userInfo.email || userInfo.name}</span>
            <button onClick={handleSignOut} className="sign-out-btn">
              Sign Out
            </button>
          </div>
        )}
      </header>

      <main className="main-content">
        {!isSignedIn ? (
          <div className="sign-in-section">
            <h2>Sign in with Google</h2>
            <p>Please sign in to create calendar events</p>
            <button 
              onClick={handleGoogleSignIn} 
              className="google-signin-btn"
              disabled={loading}
            >
              {loading ? 'Connecting...' : 'Sign in with Google'}
            </button>
            {error && <div className="error-message">{error}</div>}
          </div>
        ) : (
          <div className="form-section">
            <h2>Create Calendar Event</h2>
            <form onSubmit={handleSubmit} className="event-form">
              <div className="form-group">
                <label htmlFor="title">Event Title *</label>
                <input
                  type="text"
                  id="title"
                  name="title"
                  value={formData.title}
                  onChange={handleInputChange}
                  required
                  placeholder="Enter event title"
                />
              </div>

              <div className="form-group">
                <label htmlFor="description">Description</label>
                <textarea
                  id="description"
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                  rows="4"
                  placeholder="Enter event description"
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="startDate">Start Date *</label>
                  <input
                    type="date"
                    id="startDate"
                    name="startDate"
                    value={formData.startDate}
                    onChange={handleInputChange}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="startTime">Start Time *</label>
                  <input
                    type="time"
                    id="startTime"
                    name="startTime"
                    value={formData.startTime}
                    onChange={handleInputChange}
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="endDate">End Date *</label>
                  <input
                    type="date"
                    id="endDate"
                    name="endDate"
                    value={formData.endDate}
                    onChange={handleInputChange}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="endTime">End Time *</label>
                  <input
                    type="time"
                    id="endTime"
                    name="endTime"
                    value={formData.endTime}
                    onChange={handleInputChange}
                    required
                  />
                </div>
              </div>

              {error && <div className="error-message">{error}</div>}

              <button type="submit" className="submit-btn" disabled={loading}>
                {loading ? 'Processing...' : 'Create Event'}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;

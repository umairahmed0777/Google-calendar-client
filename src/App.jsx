import { useState, useEffect } from 'react';
import axios from 'axios';
import './App.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

function App() {
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userInfo, setUserInfo] = useState(null);
  const [selectedProvider, setSelectedProvider] = useState('google'); // 'google' or 'outlook'
  const [showProviderOptions, setShowProviderOptions] = useState(false);
  const [activeTab, setActiveTab] = useState('create'); // 'create', 'list'
  const [events, setEvents] = useState([]);
  const [editingEvent, setEditingEvent] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    location: '',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
    // Recurrence fields
    isRecurring: false,
    recurrenceFrequency: 'daily',
    recurrenceInterval: 1,
    recurrenceDaysOfWeek: [],
    recurrenceEndType: 'never', // 'never', 'count', 'date'
    recurrenceCount: 1,
    recurrenceEndDate: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null); // { eventId, event, isRecurring }
  const [currentWeekStart, setCurrentWeekStart] = useState(() => {
    // Initialize to start of current week (Monday)
    const today = new Date();
    const day = today.getDay();
    const diff = today.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
    const monday = new Date(today.setDate(diff));
    monday.setHours(0, 0, 0, 0);
    return monday;
  });

  // Check if user is already signed in (from localStorage)
  useEffect(() => {
    const checkAuth = async () => {
      const savedUserInfo = localStorage.getItem('userInfo');
      if (savedUserInfo) {
        try {
          const user = JSON.parse(savedUserInfo);
          
          // Verify authentication with backend
          try {
            const { data } = await axios.get(`${API_BASE_URL}/api/auth/check`, {
              params: { userId: user.id },
            });
            
            if (data.authenticated) {
              setUserInfo(user);
              setIsSignedIn(true);
            } else {
              // Not authenticated, clear localStorage
              localStorage.removeItem('userInfo');
              setUserInfo(null);
              setIsSignedIn(false);
            }
          } catch (err) {
            console.error('Auth check failed:', err);
            // If check fails, still try to use saved user info
            setUserInfo(user);
            setIsSignedIn(true);
          }
        } catch (err) {
          console.error('Error parsing saved user info:', err);
          localStorage.removeItem('userInfo');
        }
      }
    };
    
    checkAuth();
  }, []);

  // Load events when signed in and on list tab, or when week changes
  useEffect(() => {
    if (isSignedIn && userInfo && activeTab === 'list') {
      loadEvents();
    }
  }, [isSignedIn, userInfo, activeTab, currentWeekStart]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-dismiss error messages after 3 seconds
  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => {
        setError(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const handleSignInClick = () => {
    setShowProviderOptions(true);
    setError(null);
  };

  const handleGoogleSignIn = async () => {
    try {
      setLoading(true);
      setError(null);
      setSelectedProvider('google');

      const { data } = await axios.get(`${API_BASE_URL}/api/auth/google`);
      window.location.href = data.authUrl;
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to initiate Google sign-in');
      console.error('Sign-in error:', err);
      setLoading(false);
    }
  };

  const handleMicrosoftSignIn = async () => {
    try {
      setLoading(true);
      setError(null);
      setSelectedProvider('outlook');

      const { data } = await axios.get(`${API_BASE_URL}/api/auth/microsoft`);
      window.location.href = data.authUrl;
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to initiate Microsoft sign-in');
      console.error('Sign-in error:', err);
      setLoading(false);
    }
  };

  const handleOAuthCallback = async (code, provider = 'google') => {
    try {
      setLoading(true);
      setError(null);

      const endpoint = provider === 'outlook' || provider === 'microsoft' || provider === 'teams'
        ? `${API_BASE_URL}/api/auth/microsoft/callback`
        : `${API_BASE_URL}/api/auth/google/callback`;

      const { data } = await axios.post(endpoint, {
        code,
      });

      if (data.success) {
        setIsSignedIn(true);
        setUserInfo(data.user);
        setSelectedProvider(provider);
        localStorage.setItem('userInfo', JSON.stringify(data.user));
        localStorage.setItem('selectedProvider', provider);
      }
    } catch (err) {
      const providerName = provider === 'outlook' || provider === 'microsoft' || provider === 'teams' ? 'Microsoft' : 'Google';
      setError(err.response?.data?.error || `Failed to complete sign-in with ${providerName}`);
      console.error('OAuth callback error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const state = urlParams.get('state');
    
    if (code) {
      // Determine provider from state or default to google
      const provider = state === 'microsoft-oauth-state' ? 'outlook' : 'google';
      handleOAuthCallback(code, provider);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Load selected provider from localStorage on mount
  useEffect(() => {
    const savedProvider = localStorage.getItem('selectedProvider');
    if (savedProvider) {
      setSelectedProvider(savedProvider);
    }
  }, []);

  const loadEvents = async () => {
    try {
      // Verify authentication before loading events
      try {
        const { data: authCheck } = await axios.get(`${API_BASE_URL}/api/auth/check`, {
          params: { userId: userInfo.id, provider: selectedProvider },
        });
        
        if (!authCheck.authenticated) {
          setError('Session expired. Please sign in again.');
          handleSignOut();
          return;
        }
      } catch (err) {
        console.error('Auth check failed:', err);
        setError('Authentication check failed. Please sign in again.');
        handleSignOut();
        return;
      }

      setLoading(true);
      setError(null);
      
      // Get week range for filtering events
      const { weekStart, weekEnd } = getWeekRange(currentWeekStart);
      
      const { data } = await axios.get(`${API_BASE_URL}/api/calendar/events`, {
        params: {
          userId: userInfo.id,
          provider: selectedProvider,
          startDate: weekStart.toISOString(),
          endDate: weekEnd.toISOString(),
          maxResults: 50, // Increased to ensure we get all events in the week
        },
      });

      if (data.success) {
        setEvents(data.events || []);
      } else {
        setError(data.error || 'Failed to load events');
      }
    } catch (err) {
      const errorMessage = err.response?.data?.error || 'Failed to load events';
      setError(errorMessage);
      console.error('Load events error:', err);
      
      // If authentication error, sign out user
      if (err.response?.status === 401 || errorMessage.includes('sign in')) {
        setTimeout(() => {
          handleSignOut();
          setError('Session expired. Please sign in again.');
        }, 2000);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleDayOfWeekToggle = (day) => {
    setFormData((prev) => {
      const days = [...prev.recurrenceDaysOfWeek];
      const dayIndex = days.indexOf(day.toString());
      if (dayIndex > -1) {
        days.splice(dayIndex, 1);
      } else {
        days.push(day.toString());
      }
      return {
        ...prev,
        recurrenceDaysOfWeek: days,
      };
    });
  };

  const resetForm = () => {
    setFormData({
      title: '',
      description: '',
      location: '',
      startDate: '',
      startTime: '',
      endDate: '',
      endTime: '',
      // Recurrence fields
      isRecurring: false,
      recurrenceFrequency: 'daily',
      recurrenceInterval: 1,
      recurrenceDaysOfWeek: [],
      recurrenceEndType: 'never',
      recurrenceCount: 1,
      recurrenceEndDate: '',
    });
    setEditingEvent(null);
  };

  const fillFormFromEvent = (event) => {
    const startDate = new Date(event.start);
    const endDate = new Date(event.end);
    
    // Parse recurrence if present
    let recurrenceData = {
      isRecurring: false,
      recurrenceFrequency: 'daily',
      recurrenceInterval: 1,
      recurrenceDaysOfWeek: [],
      recurrenceEndType: 'never',
      recurrenceCount: 1,
      recurrenceEndDate: '',
    };

    if (event.recurrence) {
      recurrenceData.isRecurring = true;
      recurrenceData.recurrenceFrequency = event.recurrence.frequency || 'daily';
      recurrenceData.recurrenceInterval = event.recurrence.interval || 1;
      recurrenceData.recurrenceDaysOfWeek = event.recurrence.daysOfWeek || [];
      
      if (event.recurrence.count) {
        recurrenceData.recurrenceEndType = 'count';
        recurrenceData.recurrenceCount = event.recurrence.count;
      } else if (event.recurrence.endDate) {
        recurrenceData.recurrenceEndType = 'date';
        recurrenceData.recurrenceEndDate = new Date(event.recurrence.endDate).toISOString().split('T')[0];
      } else {
        recurrenceData.recurrenceEndType = 'never';
      }
    }
    
    setFormData({
      title: event.title || '',
      description: stripHtml(event.description || ''),
      location: event.location || '',
      startDate: startDate.toISOString().split('T')[0],
      startTime: startDate.toTimeString().slice(0, 5),
      endDate: endDate.toISOString().split('T')[0],
      endTime: endDate.toTimeString().slice(0, 5),
      ...recurrenceData,
    });
    setEditingEvent(event);
    setActiveTab('create');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!isSignedIn || !userInfo) {
      setError('Please sign in first');
      return;
    }

    // Verify authentication before submitting
    try {
        const { data: authCheck } = await axios.get(`${API_BASE_URL}/api/auth/check`, {
          params: { userId: userInfo.id, provider: selectedProvider },
        });
      
      if (!authCheck.authenticated) {
        setError('Session expired. Please sign in again.');
        handleSignOut();
        return;
      }
    } catch (err) {
      console.error('Auth check failed:', err);
      setError('Authentication check failed. Please sign in again.');
      handleSignOut();
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const startDateTime = new Date(`${formData.startDate}T${formData.startTime}`);
      const endDateTime = new Date(`${formData.endDate}T${formData.endTime}`);

      if (isNaN(startDateTime.getTime())) {
        setError('Invalid start date or time');
        setLoading(false);
        return;
      }

      if (isNaN(endDateTime.getTime())) {
        setError('Invalid end date or time');
        setLoading(false);
        return;
      }

      if (startDateTime >= endDateTime) {
        setError('End time must be after start time');
        setLoading(false);
        return;
      }

      const eventData = {
        title: formData.title.trim(),
        description: formData.description.trim() || '',
        location: formData.location.trim() || '',
        start: startDateTime.toISOString(),
        end: endDateTime.toISOString(),
      };

      // Add recurrence if enabled
      if (formData.isRecurring) {
        const recurrence = {
          frequency: formData.recurrenceFrequency,
          interval: parseInt(formData.recurrenceInterval, 10) || 1,
          startDate: startDateTime,
        };

        // Add days of week for weekly recurrence
        if (formData.recurrenceFrequency === 'weekly' && formData.recurrenceDaysOfWeek.length > 0) {
          recurrence.daysOfWeek = formData.recurrenceDaysOfWeek.map(day => parseInt(day, 10));
        }

        // Add end condition
        if (formData.recurrenceEndType === 'count') {
          recurrence.count = parseInt(formData.recurrenceCount, 10) || 1;
        } else if (formData.recurrenceEndType === 'date' && formData.recurrenceEndDate) {
          recurrence.endDate = new Date(formData.recurrenceEndDate).toISOString();
        }

        eventData.recurrence = recurrence;
      }

      let response;
      if (editingEvent) {
        // Update existing event
        response = await axios.put(
          `${API_BASE_URL}/api/calendar/events/${editingEvent.id}`,
          {
            userId: userInfo.id,
            provider: selectedProvider,
            ...eventData,
          }
        );
      } else {
        // Create new event
        console.log('📤 Sending event creation request:', {
          userId: userInfo.id,
          userIdType: typeof userInfo.id,
          provider: selectedProvider,
          eventData,
        });
        
        response = await axios.post(`${API_BASE_URL}/api/calendar/events`, {
          userId: userInfo.id,
          provider: selectedProvider,
          ...eventData,
        });
      }

      const { data } = response;

      if (data.success) {
        resetForm();
        setSuccess(editingEvent 
          ? `Event "${data.event.title}" updated successfully!`
          : `Event "${data.event.title}" created successfully!`
        );
        
        // Reload events if on list tab
        if (activeTab === 'list') {
          await loadEvents();
        }
        
        // Switch to list tab after creation
        if (!editingEvent) {
          setTimeout(() => {
            setActiveTab('list');
            setSuccess(null);
          }, 2000);
        } else {
          setTimeout(() => setSuccess(null), 3000);
        }
      } else {
        setError(data.error || 'Failed to save event');
      }
    } catch (err) {
      const errorMessage = err.response?.data?.error || err.message || 'Failed to save event';
      setError(errorMessage);
      console.error('Save event error:', err);
      
      // If authentication error, sign out user
      if (err.response?.status === 401 || errorMessage.includes('sign in')) {
        setTimeout(() => {
          handleSignOut();
          setError('Session expired. Please sign in again.');
        }, 2000);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteClick = (eventId, event = null) => {
    // Check if this is a recurring event
    const hasRecurrence = event?.recurrence !== null && event?.recurrence !== undefined;
    const hasRecurringEventId = event?.recurringEventId !== null && event?.recurringEventId !== undefined && event?.recurringEventId !== '';
    const hasSeriesMasterId = event?.seriesMasterId !== null && event?.seriesMasterId !== undefined && event?.seriesMasterId !== '';
    
    const isRecurring = hasRecurrence || hasRecurringEventId || hasSeriesMasterId;
    
    // Show custom confirmation modal
    setDeleteConfirm({
      eventId,
      event,
      isRecurring,
    });
  };

  const handleDeleteCancel = () => {
    setDeleteConfirm(null);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteConfirm) return;

    const { eventId, isRecurring } = deleteConfirm;

    try {
      setLoading(true);
      setError(null);
      setDeleteConfirm(null); // Close modal

      const { data } = await axios.delete(
        `${API_BASE_URL}/api/calendar/events/${eventId}`,
        {
          data: {
            userId: userInfo.id,
            provider: selectedProvider,
          },
        }
      );

      if (data.success) {
        setSuccess(isRecurring 
          ? 'Recurring series deleted successfully!'
          : 'Event deleted successfully!');
        await loadEvents();
        setTimeout(() => setSuccess(null), 2000);
      } else {
        setError(data.error || 'Failed to delete event');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete event');
      console.error('Delete event error:', err);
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
      setSelectedProvider('google');
      localStorage.removeItem('userInfo');
      localStorage.removeItem('selectedProvider');
      resetForm();
      setEvents([]);
      setActiveTab('create');
    } catch (err) {
      console.error('Sign-out error:', err);
      setIsSignedIn(false);
      setUserInfo(null);
      setSelectedProvider('google');
      localStorage.removeItem('userInfo');
      localStorage.removeItem('selectedProvider');
    }
  };

  const formatDateTime = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Strip HTML tags from text to prevent HTML from being displayed
  const stripHtml = (html) => {
    if (!html || typeof html !== 'string') {
      return '';
    }
    // Create a temporary div element to parse HTML
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    // Get text content (automatically strips HTML)
    return tmp.textContent || tmp.innerText || '';
  };

  // Get start and end of week from a given date
  const getWeekRange = (date) => {
    const weekStart = new Date(date);
    const day = weekStart.getDay();
    const diff = weekStart.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
    weekStart.setDate(diff);
    weekStart.setHours(0, 0, 0, 0);
    
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);
    
    return { weekStart, weekEnd };
  };

  // Format week range for display
  const formatWeekRange = (weekStart) => {
    const { weekEnd } = getWeekRange(weekStart);
    const startStr = weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endStr = weekEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return `${startStr} - ${endStr}`;
  };

  // Navigate to previous week
  const goToPreviousWeek = () => {
    const newWeekStart = new Date(currentWeekStart);
    newWeekStart.setDate(newWeekStart.getDate() - 7);
    setCurrentWeekStart(newWeekStart);
  };

  // Navigate to next week
  const goToNextWeek = () => {
    const newWeekStart = new Date(currentWeekStart);
    newWeekStart.setDate(newWeekStart.getDate() + 7);
    setCurrentWeekStart(newWeekStart);
  };

  // Navigate to current week
  const goToCurrentWeek = () => {
    const today = new Date();
    const day = today.getDay();
    const diff = today.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(today.setDate(diff));
    monday.setHours(0, 0, 0, 0);
    setCurrentWeekStart(monday);
  };

  // Format recurrence for display
  const formatRecurrence = (recurrence) => {
    if (!recurrence) return '';
    
    const frequencyMap = {
      daily: 'Daily',
      weekly: 'Weekly',
      monthly: 'Monthly',
      yearly: 'Yearly',
    };
    
    let text = frequencyMap[recurrence.frequency] || recurrence.frequency;
    
    if (recurrence.interval > 1) {
      text = `Every ${recurrence.interval} ${recurrence.frequency === 'daily' ? 'days' :
              recurrence.frequency === 'weekly' ? 'weeks' :
              recurrence.frequency === 'monthly' ? 'months' : 'years'}`;
    }
    
    if (recurrence.frequency === 'weekly' && recurrence.daysOfWeek && recurrence.daysOfWeek.length > 0) {
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const days = recurrence.daysOfWeek.map(day => dayNames[day]).join(', ');
      text += ` on ${days}`;
    }
    
    if (recurrence.count) {
      text += ` (${recurrence.count} occurrence${recurrence.count > 1 ? 's' : ''})`;
    } else if (recurrence.endDate) {
      const endDate = new Date(recurrence.endDate);
      text += ` until ${endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    
    return text;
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
            <h2>Sign in to Calendar</h2>
            <p>Please sign in to manage your calendar events</p>
            {!showProviderOptions ? (
              <button 
                onClick={handleSignInClick} 
                className="sign-in-main-btn"
                disabled={loading}
              >
                Sign in to Calendar
              </button>
            ) : (
              <div className="sign-in-buttons">
                <button 
                  onClick={handleGoogleSignIn} 
                  className="google-signin-btn"
                  disabled={loading}
                >
                  {loading && selectedProvider === 'google' ? 'Connecting...' : 'Continue with Google'}
                </button>
                <button 
                  onClick={handleMicrosoftSignIn} 
                  className="microsoft-signin-btn"
                  disabled={loading}
                >
                  {loading && selectedProvider === 'outlook' ? 'Connecting...' : 'Continue with Microsoft'}
                </button>
              </div>
            )}
            {error && <div className="error-message">{error}</div>}
          </div>
        ) : (
          <>
            {/* Tabs */}
            <div className="tabs">
              <button
                className={`tab-btn ${activeTab === 'create' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('create');
                  resetForm();
                }}
              >
                {editingEvent ? 'Edit Event' : 'Create Event'}
              </button>
              <button
                className={`tab-btn ${activeTab === 'list' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('list');
                  loadEvents();
                }}
              >
                My Events
              </button>
            </div>

            {/* Success Message */}
            {success && <div className="success-message">{success}</div>}
            {error && <div className="error-message">{error}</div>}

            {/* Create/Edit Event Form */}
            {activeTab === 'create' && (
              <div className="form-section">
                <h2>{editingEvent ? 'Edit Event' : 'Create Calendar Event'}</h2>
                {editingEvent && (
                  <button onClick={resetForm} className="cancel-edit-btn">
                    Cancel Edit
                  </button>
                )}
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

                  <div className="form-group">
                    <label htmlFor="location">Location</label>
                    <input
                      type="text"
                      id="location"
                      name="location"
                      value={formData.location}
                      onChange={handleInputChange}
                      placeholder="Enter event location"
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

                  {/* Recurrence Section */}
                  <div className="recurrence-section">
                    <div className="form-group">
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          name="isRecurring"
                          checked={formData.isRecurring}
                          onChange={handleInputChange}
                        />
                        <span>Make this a recurring event</span>
                      </label>
                    </div>

                    {formData.isRecurring && (
                      <div className="recurrence-options">
                        <div className="form-row">
                          <div className="form-group">
                            <label htmlFor="recurrenceFrequency">Frequency *</label>
                            <select
                              id="recurrenceFrequency"
                              name="recurrenceFrequency"
                              value={formData.recurrenceFrequency}
                              onChange={handleInputChange}
                              required
                            >
                              <option value="daily">Daily</option>
                              <option value="weekly">Weekly</option>
                              <option value="monthly">Monthly</option>
                              <option value="yearly">Yearly</option>
                            </select>
                          </div>

                          <div className="form-group">
                            <label htmlFor="recurrenceInterval">Repeat Every</label>
                            <input
                              type="number"
                              id="recurrenceInterval"
                              name="recurrenceInterval"
                              value={formData.recurrenceInterval}
                              onChange={handleInputChange}
                              min="1"
                              required
                            />
                            <span className="interval-label">
                              {formData.recurrenceFrequency === 'daily' ? 'day(s)' :
                               formData.recurrenceFrequency === 'weekly' ? 'week(s)' :
                               formData.recurrenceFrequency === 'monthly' ? 'month(s)' :
                               'year(s)'}
                            </span>
                          </div>
                        </div>

                        {/* Days of Week for Weekly Recurrence */}
                        {formData.recurrenceFrequency === 'weekly' && (
                          <div className="form-group">
                            <label>Days of Week</label>
                            <div className="days-of-week">
                              {[
                                { value: 0, label: 'Sun' },
                                { value: 1, label: 'Mon' },
                                { value: 2, label: 'Tue' },
                                { value: 3, label: 'Wed' },
                                { value: 4, label: 'Thu' },
                                { value: 5, label: 'Fri' },
                                { value: 6, label: 'Sat' },
                              ].map((day) => (
                                <label key={day.value} className="day-checkbox">
                                  <input
                                    type="checkbox"
                                    checked={formData.recurrenceDaysOfWeek.includes(day.value.toString())}
                                    onChange={() => handleDayOfWeekToggle(day.value)}
                                  />
                                  <span>{day.label}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* End Condition */}
                        <div className="form-group">
                          <label htmlFor="recurrenceEndType">Ends</label>
                          <select
                            id="recurrenceEndType"
                            name="recurrenceEndType"
                            value={formData.recurrenceEndType}
                            onChange={handleInputChange}
                          >
                            <option value="never">Never</option>
                            <option value="count">After</option>
                            <option value="date">On Date</option>
                          </select>
                        </div>

                        {formData.recurrenceEndType === 'count' && (
                          <div className="form-group">
                            <label htmlFor="recurrenceCount">Number of Occurrences</label>
                            <input
                              type="number"
                              id="recurrenceCount"
                              name="recurrenceCount"
                              value={formData.recurrenceCount}
                              onChange={handleInputChange}
                              min="1"
                              required
                            />
                          </div>
                        )}

                        {formData.recurrenceEndType === 'date' && (
                          <div className="form-group">
                            <label htmlFor="recurrenceEndDate">End Date</label>
                            <input
                              type="date"
                              id="recurrenceEndDate"
                              name="recurrenceEndDate"
                              value={formData.recurrenceEndDate}
                              onChange={handleInputChange}
                              required
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <button type="submit" className="submit-btn" disabled={loading}>
                    {loading ? 'Processing...' : editingEvent ? 'Update Event' : 'Create Event'}
                  </button>
                </form>
              </div>
            )}

            {/* Events List */}
            {activeTab === 'list' && (
              <div className="events-section">
                <div className="events-header">
                  <h2>My Calendar Events</h2>
                  <div className="week-navigation">
                    <button 
                      onClick={goToPreviousWeek} 
                      className="week-nav-btn" 
                      disabled={loading}
                      title="Previous Week"
                    >
                      ←
                    </button>
                    <div className="week-range">
                      <span className="week-range-text">{formatWeekRange(currentWeekStart)}</span>
                      <button 
                        onClick={goToCurrentWeek} 
                        className="current-week-btn"
                        disabled={loading}
                        title="Go to Current Week"
                      >
                        Today
                      </button>
                    </div>
                    <button 
                      onClick={goToNextWeek} 
                      className="week-nav-btn" 
                      disabled={loading}
                      title="Next Week"
                    >
                      →
                    </button>
                  </div>
                  <button onClick={loadEvents} className="refresh-btn" disabled={loading}>
                    {loading ? 'Loading...' : 'Refresh'}
                  </button>
                </div>

                {loading && events.length === 0 ? (
                  <div className="loading-message">Loading events...</div>
                ) : events.length === 0 ? (
                  <div className="empty-message">No events found. Create your first event!</div>
                ) : (
                  <div className="events-list">
                    {events.map((event) => (
                      <div key={event.id} className="event-card">
                        <div className="event-header">
                          <h3>{event.title || 'Untitled Event'}</h3>
                          <div className="event-actions">
                            <button
                              onClick={() => fillFormFromEvent(event)}
                              className="edit-btn"
                              title="Edit event"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeleteClick(event.id, event)}
                              className="delete-btn"
                              title={event.recurrence ? "Delete recurring event series" : "Delete event"}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                        {event.description && (
                          <p className="event-description">{stripHtml(event.description)}</p>
                        )}
                        {event.location && (
                          <p className="event-location">📍 {event.location}</p>
                        )}
                        <div className="event-dates">
                          <div>
                            <strong>Start:</strong> {formatDateTime(event.start)}
                          </div>
                          <div>
                            <strong>End:</strong> {formatDateTime(event.end)}
                          </div>
                        </div>
                        {event.recurrence && (
                          <div className="event-recurrence">
                            <strong>🔄 Recurring:</strong> {formatRecurrence(event.recurrence)}
                          </div>
                        )}
                        {event.htmlLink && (
                          <a
                            href={event.htmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="view-calendar-link"
                          >
                            View in Calendar →
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="modal-overlay" onClick={handleDeleteCancel}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Delete Event</h3>
              <button 
                className="modal-close-btn" 
                onClick={handleDeleteCancel}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              {deleteConfirm.isRecurring ? (
                <>
                  <p className="modal-message">
                    This is a recurring event. Deleting it will remove the entire series. Are you sure?
                  </p>
                  <div className="modal-options">
                    <button
                      className="modal-btn modal-btn-danger"
                      onClick={handleDeleteConfirm}
                      disabled={loading}
                    >
                      Delete Entire Series
                    </button>
                    <button
                      className="modal-btn modal-btn-secondary"
                      onClick={handleDeleteCancel}
                      disabled={loading}
                    >
                      Cancel
                    </button>
                  </div>
                  <p className="modal-hint">
                    This will delete all occurrences of this recurring event.
                  </p>
                </>
              ) : (
                <>
                  <p className="modal-message">
                    Are you sure you want to delete this event?
                  </p>
                  <div className="modal-options">
                    <button
                      className="modal-btn modal-btn-danger"
                      onClick={handleDeleteConfirm}
                      disabled={loading}
                    >
                      Delete Event
                    </button>
                    <button
                      className="modal-btn modal-btn-secondary"
                      onClick={handleDeleteCancel}
                      disabled={loading}
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

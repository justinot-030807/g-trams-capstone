import React, { useState, useEffect, useMemo } from 'react';
import { GASAN_BARANGAYS, TODA_LIST, getTodasForBarangay } from '../utils/constants';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import {  UserPlus,  Eye,  EyeOff,  Loader2,  CheckCircle2,  Check,  X,  ArrowLeft,  User,  Lock,  MapPin,  Building2,  Mail,  AlertCircle,
  ChevronDown,
  AlertTriangle,
  Info,
  Hash,
  ShieldAlert
} from 'lucide-react';
import GoogleAuthButton from '../components/GoogleAuthButton';
import GoogleOnboardingModal from '../components/GoogleOnboardingModal';
import TermsPolicyModal from '../components/common/TermsPolicyModal';
import LguAdvisoryModal from '../components/common/LguAdvisoryModal';
import AuthNavbar from '../components/common/AuthNavbar';
import AuthFooter from '../components/common/AuthFooter';
import InteractiveLogo from '../components/common/InteractiveLogo';
import { unwrapGoogleProfile, resilientApiFetch } from '../utils/googleAuthUtils';
import { sanitizeDualContactInput, getContactValidationError } from '../utils/contactValidation';
import { extractNameTokens } from '../utils/nameMatcher';

const Register = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const incomingGoogle = unwrapGoogleProfile(location.state?.googleProfile);

  const [step, setStep] = useState(1);  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [isDeliveryError, setIsDeliveryError] = useState(false);
  const [success, setSuccess] = useState('');
  const [formData, setFormData] = useState({
    name: incomingGoogle?.name || '',    address: '',    contact: incomingGoogle?.email || '',
    password: '',    confirmPassword: '',    todaAssociation: '',
    bodyNumber: '',
    role: 'operator'
  });
  const [otpCode, setOtpCode] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [passwordBlurred, setPasswordBlurred] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Official LGU Advisory Notice Modal (Registration Harang)
  const [lguAdvisoryModal, setLguAdvisoryModal] = useState({
    isOpen: false,
    advisory: null,
    message: ''
  });

  // Google Sign-In Streamlined Onboarding
  const [googleOnboardingProfile, setGoogleOnboardingProfile] = useState(incomingGoogle || null);
  const [showGoogleOnboarding, setShowGoogleOnboarding] = useState(Boolean(incomingGoogle));

  // Live TODA Roster Membership Status Check
  const [todaCheckResult, setTodaCheckResult] = useState(null);
  const [isCheckingToda, setIsCheckingToda] = useState(false);

  useEffect(() => {
    if (!formData.todaAssociation || formData.todaAssociation === 'NON-TODA') {
      setTodaCheckResult(null);
      setIsCheckingToda(false);
      return;
    }

    if (!formData.name || !formData.bodyNumber) {
      setIsCheckingToda(false);
      setTodaCheckResult({
        status: 'pending_input',
        message: 'Punan ang inyong Legal Name at Assigned Body Number upang masuri ang roster status.'
      });
      return;
    }

    // Clear stale verification immediately when inputs change to prevent debounce race
    let cancelled = false;
    const controller = new AbortController();
    setTodaCheckResult(null);
    setIsCheckingToda(true);

    const timer = setTimeout(async () => {
      try {
        const res = await resilientApiFetch('/api/v1/auth/verify-roster', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            fullName: formData.name,
            todaAssociation: formData.todaAssociation,
            bodyNumber: formData.bodyNumber
          })
        });
        const data = await res.json();
        if (!cancelled) {
          setTodaCheckResult(data);
        }
      } catch (e) {
        if (!cancelled && e?.name !== 'AbortError') {
          console.error('TODA check error in Register:', e);
        }
      } finally {
        if (!cancelled) {
          setIsCheckingToda(false);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [formData.todaAssociation, formData.name, formData.bodyNumber]);

  // Ensure light canvas consistency for auth view
  useEffect(() => {
    document.documentElement.classList.add('auth-view');
    document.body.classList.add('auth-view');
    document.documentElement.style.backgroundColor = '#F6F5F3';
    document.body.style.backgroundColor = '#F6F5F3';
    return () => {
      document.documentElement.classList.remove('auth-view');
      document.body.classList.remove('auth-view');
      document.documentElement.style.backgroundColor = '';
      document.body.style.backgroundColor = '';
    };
  }, []);

  useEffect(() => {
    let timer;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown(prev => (prev > 1 ? prev - 1 : 0));
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [resendCooldown]);

  const passwordRules = [
    { id: 'length', label: 'At least 8 characters', met: (formData.password || '').length >= 8 },
    { id: 'upper', label: 'At least 1 uppercase letter (A-Z)', met: /[A-Z]/.test(formData.password || '') },
    { id: 'lower', label: 'At least 1 lowercase letter (a-z)', met: /[a-z]/.test(formData.password || '') },
    { id: 'number', label: 'At least 1 number (0-9)', met: /[0-9]/.test(formData.password || '') },
    { id: 'special', label: 'At least 1 special symbol (!@#$%^&*)', met: /[^A-Za-z0-9]/.test(formData.password || '') }
  ];
  const isPasswordQualified = passwordRules.every(r => r.met);

  // Dynamic TODA list filtered strictly by applicant's Barangay Residence
  const availableTodas = useMemo(() => {
    return getTodasForBarangay(formData.address);
  }, [formData.address]);

  const clearFieldError = (...keys) => {
    setFieldErrors(prev => {
      let changed = false;
      const next = { ...prev };
      for (const k of keys) {
        if (next[k]) {
          delete next[k];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'name' || name === 'todaAssociation' || name === 'address') {
      setTodaCheckResult(null);
    }
    if (name === 'address') {
      const validTodas = getTodasForBarangay(value);
      setFormData(prev => ({        ...prev,        address: value,
        todaAssociation: validTodas.includes(prev.todaAssociation) ? prev.todaAssociation : ''
      }));
      clearFieldError('address', 'todaAssociation', 'bodyNumber');
    } else if (name === 'contact') {
      setFormData(prev => ({ ...prev, contact: sanitizeDualContactInput(value) }));
      clearFieldError('contact');
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
      if (name === 'password') {
        clearFieldError('password', 'confirmPassword');
      } else if (name === 'name') {
        clearFieldError('name', 'bodyNumber');
      } else {
        clearFieldError(name);
      }
    }
    if (error) setError('');
  };

  const scrollToFirstInvalidField = (errorsMap) => {
    const order = ['name', 'address', 'todaAssociation', 'bodyNumber', 'contact', 'password', 'confirmPassword', 'terms'];
    const firstKey = order.find((k) => Boolean(errorsMap[k]));
    if (!firstKey) return;
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-register-field="${firstKey}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (typeof el.focus === 'function') el.focus();
      }
    });
  };

  const handleSubmitRegisterForm = async (e) => {
    e.preventDefault();
    handleRequestOTP(e);
  };

  const handleRequestOTP = async (e) => {
    e.preventDefault();
    if (isLoading || isCheckingToda) return;
    setHasAttemptedSubmit(true);
    setError('');
    setIsDeliveryError(false);
    setSuccess('');

    const nextFieldErrors = {};

    // 1. Full Name validation
    const trimmedName = (formData.name || '').trim();
    if (!trimmedName || trimmedName.length < 2) {
      nextFieldErrors.name = 'Full legal name is required (at least 2 characters).';
    } else if (extractNameTokens(trimmedName).length < 2) {
      nextFieldErrors.name = 'Incomplete name: please enter both your First Name and Surname as listed in the TODA Masterlist.';
    }

    // 2. Barangay validation
    if (!formData.address) {
      nextFieldErrors.address = 'Please select your Barangay in Gasan.';
    }

    // 3. TODA Association validation
    if (!formData.todaAssociation || formData.todaAssociation === '' || formData.todaAssociation === 'NON-TODA') {
      nextFieldErrors.todaAssociation = 'Please select an accredited TODA Association.';
    }

    // 4. Body Number validation
    if (!formData.bodyNumber || !formData.bodyNumber.trim()) {
      nextFieldErrors.bodyNumber = 'Assigned Body Number from your TODA Masterlist is required.';
    }

    // 5. Live TODA Roster mismatch mapping (pinpoint the exact conflicting field)
    if (todaCheckResult && todaCheckResult.verified === false) {
      if (todaCheckResult.status === 'incomplete_name') {
        nextFieldErrors.name = nextFieldErrors.name || todaCheckResult.message || 'Please enter both your First Name and Surname.';
      } else if (todaCheckResult.status === 'wrong_body_number') {
        nextFieldErrors.bodyNumber = todaCheckResult.message || 'Body Number does not match your record in the TODA Masterlist.';
      } else if (todaCheckResult.status === 'body_number_taken') {
        nextFieldErrors.name = nextFieldErrors.name || 'Full Name spelling does not match the registered operator for this Body Number.';
        nextFieldErrors.bodyNumber = 'Body Number is assigned to a different operator name in the TODA Masterlist.';
      } else if (todaCheckResult.status === 'not_in_roster') {
        nextFieldErrors.name = nextFieldErrors.name || 'Name and Body Number combination was not found in the official TODA Masterlist.';
        nextFieldErrors.bodyNumber = 'Not found in the official TODA Masterlist for this name.';
      } else if (todaCheckResult.status === 'no_roster_on_file') {
        nextFieldErrors.todaAssociation = todaCheckResult.message || 'No approved TODA masterlist on file for this association yet.';
      }
    }

    // 6. Specific Contact (Email or 11-digit PH Mobile) validation
    const contactErr = getContactValidationError(formData.contact, { allowEmail: true, optional: false });
    if (contactErr) {
      nextFieldErrors.contact = contactErr;
    }

    // 7. Specific Password validation
    if (!formData.password) {
      nextFieldErrors.password = 'Password is required.';
    } else if (!isPasswordQualified) {
      const missing = passwordRules.filter((r) => !r.met).map((r) => r.label.toLowerCase());
      nextFieldErrors.password = `Password is missing: ${missing.join(', ')}.`;
    }

    // 8. Confirm Password validation
    if (!formData.confirmPassword) {
      nextFieldErrors.confirmPassword = 'Please re-enter your password to confirm.';
    } else if (formData.password !== formData.confirmPassword) {
      nextFieldErrors.confirmPassword = 'Confirm password does not match your password.';
    }

    // 9. Terms & Privacy Policy
    if (!termsAccepted) {
      nextFieldErrors.terms = 'Please accept the Terms & Privacy Policy to proceed.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);

      if (todaCheckResult && todaCheckResult.verified === false && todaCheckResult.advisory && Object.keys(nextFieldErrors).every((k) => ['name', 'bodyNumber', 'todaAssociation'].includes(k))) {
        setLguAdvisoryModal({
          isOpen: true,
          advisory: todaCheckResult.advisory,
          message: todaCheckResult.message
        });
      }

      const fieldLabels = {
        name: 'Full Name',
        address: 'Barangay',
        todaAssociation: 'TODA Association',
        bodyNumber: 'Assigned Body Number',
        contact: 'Email / Mobile Number',
        password: 'Password',
        confirmPassword: 'Confirm Password',
        terms: 'Terms & Privacy Policy'
      };
      const errorKeys = Object.keys(nextFieldErrors);
      if (errorKeys.length === 1) {
        setError(`${fieldLabels[errorKeys[0]]}: ${nextFieldErrors[errorKeys[0]]}`);
      } else {
        setError(`Please correct the highlighted fields: ${errorKeys.map((k) => fieldLabels[k]).join(', ')}.`);
      }
      scrollToFirstInvalidField(nextFieldErrors);
      return;
    }

    setFieldErrors({});

    setIsLoading(true);
    const slowTimer = setTimeout(() => setError('YOUR NETWORK SEEMS SLOW. PLEASE WAIT...'), 8000);

    const rawContact = (formData.contact || '').trim();
    const cleanContact = rawContact.includes('@') ? rawContact.toLowerCase() : rawContact.replace(/[\s\-()]/g, '');

    const payload = {
      name: (formData.name || '').trim(),
      fullName: (formData.name || '').trim(),
      address: (formData.address || '').trim(),
      contact: cleanContact,
      password: formData.password,
      confirmPassword: formData.confirmPassword,
      todaAssociation: formData.todaAssociation || 'NON-TODA',
      bodyNumber: (formData.bodyNumber || '').trim().toUpperCase(),
      role: 'operator'
    };

    try {
      const response = await resilientApiFetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      clearTimeout(slowTimer);
      const data = await response.json().catch(() => ({}));
      if (response.ok) {        setSuccess('OTP CODE SENT SUCCESSFULLY!');        setResendCooldown(60);
        setStep(2);      } else if (response.status === 503) {
        setIsDeliveryError(true);
        setError(
          data.message ||
          'Unable to deliver your verification code right now. Please check your email or phone number and try again shortly.'
        );
      } else {        const serverFieldErrors = {};
        if (Array.isArray(data.errors)) {
          for (const errItem of data.errors) {
            const rawField = String(errItem?.field || errItem?.path || '').toLowerCase();
            const msg = errItem?.message || '';
            if (!msg) continue;
            if (rawField.includes('name')) serverFieldErrors.name = msg;
            else if (rawField.includes('address') || rawField.includes('barangay')) serverFieldErrors.address = msg;
            else if (rawField.includes('toda')) serverFieldErrors.todaAssociation = msg;
            else if (rawField.includes('body')) serverFieldErrors.bodyNumber = msg;
            else if (rawField.includes('contact') || rawField.includes('email') || rawField.includes('phone')) serverFieldErrors.contact = msg;
            else if (rawField.includes('confirm')) serverFieldErrors.confirmPassword = msg;
            else if (rawField.includes('password')) serverFieldErrors.password = msg;
          }
        }

        const rosterStatus = data.rosterStatus || data.status;
        if (rosterStatus === 'incomplete_name') {
          serverFieldErrors.name = data.message || 'Please enter both your First Name and Surname.';
        } else if (rosterStatus === 'wrong_body_number') {
          serverFieldErrors.bodyNumber = data.message || 'Body Number does not match the TODA Masterlist.';
        } else if (rosterStatus === 'body_number_taken') {
          serverFieldErrors.name = 'Full Name spelling does not match the registered operator for this Body Number.';
          serverFieldErrors.bodyNumber = data.message || 'Body Number conflict in TODA Masterlist.';
        } else if (rosterStatus === 'not_in_roster') {
          serverFieldErrors.name = 'Name and Body Number combination is not in the TODA Masterlist.';
          serverFieldErrors.bodyNumber = 'Not found in the TODA Masterlist.';
        } else if (String(data.message || '').toLowerCase().includes('already exists') || String(data.message || '').toLowerCase().includes('already registered')) {
          serverFieldErrors.contact = data.message;
        }

        if (Object.keys(serverFieldErrors).length > 0) {
          setFieldErrors(serverFieldErrors);
          scrollToFirstInvalidField(serverFieldErrors);
        }

        if (response.status === 403 || data.advisory) {
          setLguAdvisoryModal({
            isOpen: true,
            advisory: data.advisory,
            message: data.message
          });
        }
        let errorMsg = data.message || data.error || 'REGISTRATION FAILED.';
        if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
          const detailed = data.errors.map(err => err.message).filter(Boolean).join('. ');
          if (detailed) errorMsg = detailed;
        }
        setError(errorMsg);      }
    } catch {      setError('CANNOT CONNECT TO THE SERVER.');    } finally {      clearTimeout(slowTimer);
      setIsLoading(false);    }
  };

  const handleResendOTP = async () => {
    if (isLoading || resendCooldown > 0) return;
    setError('');
    setIsDeliveryError(false);
    setSuccess('');
    setIsLoading(true);

    const rawContact = (formData.contact || '').trim();
    const cleanContact = rawContact.includes('@') ? rawContact.toLowerCase() : rawContact.replace(/[\s\-()]/g, '');

    const payload = {
      name: (formData.name || '').trim(),
      fullName: (formData.name || '').trim(),
      address: (formData.address || '').trim(),
      contact: cleanContact,
      password: formData.password,
      confirmPassword: formData.confirmPassword,
      todaAssociation: formData.todaAssociation || 'NON-TODA',
      bodyNumber: (formData.bodyNumber || '').trim().toUpperCase(),
      role: 'operator'
    };

    try {
      const response = await resilientApiFetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setSuccess('NEW OTP CODE SENT SUCCESSFULLY!');
        setResendCooldown(60);
      } else if (response.status === 503) {
        setIsDeliveryError(true);
        setError(
          data.message ||
          'Unable to deliver your verification code right now. Please wait a moment and click Resend Code.'
        );
      } else {
        const errorMsg = data.message || data.error || 'FAILED TO RESEND OTP.';
        setError(errorMsg.toUpperCase());
      }
    } catch {
      setError('CANNOT CONNECT TO THE SERVER.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOTP = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    setError(''); setSuccess('');
    setIsLoading(true);

    const rawContact = (formData.contact || '').trim();
    const cleanContact = rawContact.includes('@') ? rawContact.toLowerCase() : rawContact.replace(/[\s\-()]/g, '');

    try {
      const response = await resilientApiFetch('/api/v1/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({          contact: cleanContact,          otp: (otpCode || '').trim()        }),
      });
      const data = await response.json();
      if (response.ok) {
        setSuccess('ACCOUNT VERIFIED! LOGGING IN...');
        if (data.token) {
          handleAuthSuccess(data);
        } else {
          setTimeout(() => { navigate('/login'); }, 1500);
        }
      } else {
        let errorMsg = data.message || data.error || 'INVALID OTP CODE.';
        if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
          const detailed = data.errors.map(err => err.message).filter(Boolean).join('. ');
          if (detailed) errorMsg = detailed;
        }
        setError(errorMsg.toUpperCase());
      }
    } catch {      setError('CANNOT CONNECT TO THE SERVER.');    } finally {
      setIsLoading(false);
    }
  };

  const handleAuthSuccess = (data) => {
    const rawRole = data.role || data.user?.role || '';
    const normalizedRole = String(rawRole).toLowerCase().trim().replace(/_/g, ' ');

    localStorage.setItem('token', data.token);
    localStorage.setItem('role', normalizedRole);

    const currentUserId = data.user?._id || data.user?.id || data._id || data.id || '';
    if (currentUserId) localStorage.setItem('userId', currentUserId);

    if (data.name) localStorage.setItem('name', data.name);
    if (data.fullName) localStorage.setItem('name', data.fullName);
    if (data.user) {
      const userObj = { ...data.user };
      userObj.role = normalizedRole;
      localStorage.setItem('user', JSON.stringify(userObj));

      if (data.user.name || data.user.fullName) {
        localStorage.setItem('name', data.user.name || data.user.fullName);
      }
    }

    if (normalizedRole === 'admin' || normalizedRole === 'administrator' || normalizedRole === 'system admin') {
      navigate('/admin-dashboard');
    } else if (normalizedRole === 'bplo staff') {
      navigate('/llsa-dashboard');
    } else if (normalizedRole === 'cashier') {
      navigate('/cashier-dashboard');
    } else {
      navigate('/operator-dashboard');
    }
  };

  // Removed unused handleOnboardingSubmit

  const liveNameError = fieldErrors.name || (
    todaCheckResult?.status === 'incomplete_name'
      ? (todaCheckResult.message || 'Please enter both your First Name and Surname.')
      : todaCheckResult?.status === 'body_number_taken'
        ? 'Full Name spelling does not match the registered operator for this Body Number.'
        : todaCheckResult?.status === 'not_in_roster'
          ? 'Name and Body Number combination was not found in the TODA Masterlist.'
          : ''
  );

  const liveBodyError = fieldErrors.bodyNumber || (
    todaCheckResult?.status === 'wrong_body_number'
      ? (todaCheckResult.message || 'Body Number does not match your official TODA Masterlist record.')
      : todaCheckResult?.status === 'body_number_taken'
        ? 'This Body Number is registered under a different operator name.'
        : todaCheckResult?.status === 'not_in_roster'
          ? 'Not found in the TODA Masterlist for the entered name.'
          : ''
  );

  const liveTodaError = fieldErrors.todaAssociation || (
    todaCheckResult?.status === 'no_roster_on_file' ? (todaCheckResult.message || '') : ''
  );

  const getFieldInputClasses = (hasError, extra = '') =>
    `w-full pl-10 pr-3.5 h-[46px] sm:h-[48px] rounded-lg border text-base sm:text-sm text-[#1F1D1B] dark:text-[#F6F5F3] placeholder-[#6B6761] outline-none focus:outline-none transition-colors font-medium ${
      hasError
        ? 'border-[#B91C1C] dark:border-red-500 bg-red-50/40 dark:bg-red-950/20 focus:bg-white dark:focus:bg-[#1C1917] focus:border-[#B91C1C] focus:ring-1 focus:ring-[#B91C1C]'
        : 'border-[#E4E1DC] dark:border-[#2E2A27] bg-[#F6F5F3] dark:bg-[#14110F] focus:bg-white dark:focus:bg-[#1C1917] focus:border-[#9E2A2B] focus:ring-1 focus:ring-[#9E2A2B]'
    } ${extra}`;

  const getFieldSelectClasses = (hasError, hasValue, extra = '') =>
    `w-full pl-10 pr-9 h-[46px] sm:h-[48px] rounded-lg border text-base sm:text-sm outline-none focus:outline-none transition-colors font-medium appearance-none cursor-pointer ${
      hasError
        ? 'border-[#B91C1C] dark:border-red-500 bg-red-50/40 dark:bg-red-950/20 focus:bg-white dark:focus:bg-[#1C1917] focus:border-[#B91C1C] focus:ring-1 focus:ring-[#B91C1C]'
        : 'border-[#E4E1DC] dark:border-[#2E2A27] bg-[#F6F5F3] dark:bg-[#14110F] focus:bg-white dark:focus:bg-[#1C1917] focus:border-[#9E2A2B] focus:ring-1 focus:ring-[#9E2A2B]'
    } ${!hasValue ? 'text-[#6B6761] dark:text-[#A8A29E]' : 'text-[#1F1D1B] dark:text-[#F6F5F3]'} ${extra}`;

  const isTypingPhone = Boolean(formData.contact) && !/[a-zA-Z@]/.test(formData.contact);
  const typedPhoneDigits = isTypingPhone ? formData.contact.replace(/\D/g, '').length : 0;

  return (
    <div className="relative w-full bg-[#F6F5F3] dark:bg-[#14110F] flex flex-col overflow-x-hidden min-h-screen">
      {/* Zero-Lag Lightweight Watermark */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[15%] left-1/2 -translate-x-1/2 w-[420px] h-[420px] opacity-[0.035] pointer-events-none select-none">
          <img src="/gasan-logo.png" alt="" className="w-full h-full object-contain filter grayscale" />
        </div>
      </div>

      <div className="relative flex flex-col flex-1 min-h-screen">
        {/* TOP FLUSH NAVBAR */}
        <AuthNavbar />

        {/* MAIN FULL-WIDTH SPLIT LAYOUT */}
        <main className="flex-1 w-full grid grid-cols-1 md:grid-cols-12 min-h-0 bg-[#F6F5F3] dark:bg-[#14110F]">
          {/* LEFT COLUMN: HERO PHOTO BANNER WITH LIGHTENED MAROON OVERLAY */}
          <div className="md:col-span-5 lg:col-span-5 relative overflow-hidden flex flex-col justify-end p-4 sm:p-6 md:p-10 lg:p-12 h-24 sm:h-28 md:h-auto md:min-h-full md:self-stretch bg-[#3D080D]">
            {/* Background Photo (Tricycle 2 for Register) */}
            <img
              src="/tricycle-register.jpg?v=2"
              alt="Gasan Tricycle"
              className="absolute inset-0 w-full h-full object-cover object-[center_62%]"
            />
            {/* Velvet Maroon Overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-[#2A0408]/90 via-[#5E0D14]/70 to-[#3D080D]/75" />
            <div className="absolute inset-0 bg-black/20" />

            {/* Bottom: Tagline */}
            <div className="relative z-10 pb-1 sm:pb-2 md:pb-4">
              <p className="text-xs sm:text-sm md:text-base text-white font-semibold leading-snug max-w-sm drop-shadow-sm">
                Gasan Tricycle Records &amp; Application Management System
              </p>
            </div>
          </div>

          {/* RIGHT COLUMN: CLEAN FORM PANEL (No card) */}
          <div className="md:col-span-7 lg:col-span-7 flex flex-col items-center justify-start px-4 sm:px-8 md:px-14 lg:px-20 pt-3 sm:pt-6 md:pt-10 pb-4 sm:pb-8 bg-white dark:bg-[#1C1917] min-h-full">
            <div className="w-full max-w-xl">
              <div className="mb-5">
                <h1 className="text-2xl sm:text-[1.875rem] font-extrabold text-[#9E2A2B] dark:text-[#F6F5F3] tracking-[-0.025em] leading-tight">
                  {step === 1 ? 'Create operator account' : 'Verify your contact'}
                </h1>
                <div className="w-10 h-1 bg-[#D4AF37] rounded-full mt-2.5" />
                <p className="text-sm text-[#6B6761] dark:text-[#A8A29E] font-normal mt-2.5 leading-relaxed">
                  {step === 1
                    ? 'Register with your official TODA record to file and manage franchise applications.'
                    : `Enter the 6-digit verification code sent to ${formData.contact}.`}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className={`mb-3 border text-xs font-bold rounded-lg p-3 text-center shadow-sm ${
                    isDeliveryError
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-[#B45309] dark:text-amber-300 leading-relaxed'
                      : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-red-600 dark:text-red-400 tracking-wide'
                  }`}
                >
                  <p>{error}</p>
                  {isDeliveryError && (
                    <p className="mt-1 text-[11px] font-medium opacity-90">
                      Your form details are saved below — please retry once the delivery service responds.
                    </p>
                  )}
                  {error.toUpperCase().includes('ALREADY EXISTS') && (
                    <Link to="/login" className="inline-block mt-1 font-bold text-[#9E2A2B] dark:text-[#D4AF37] underline tracking-wider">
                      Click here to log in →
                    </Link>
                  )}
                </div>
              )}
              {success && (
                <div className="mb-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400 text-xs font-bold rounded-lg p-3 text-center shadow-sm tracking-wide">
                  {success}
                </div>
              )}

              {/* STEP 1: REGISTRATION FORM */}
              {step === 1 && (
                <>
                  {/* GOOGLE SIGN UP AT TOP */}
                  <div className="mb-3">
                    <GoogleAuthButton                      text="Continue with Google"
                      onSuccess={handleAuthSuccess}
                      onNewUser={(data) => {
                        if (data?.token) {
                          handleAuthSuccess(data);
                        } else {
                          const cleanProfile = unwrapGoogleProfile(data) || data;
                          setGoogleOnboardingProfile(cleanProfile);
                          setShowGoogleOnboarding(true);
                        }
                      }}
                      onError={(msg) => setError(typeof msg === 'string' ? msg : msg.message || 'Google Auth Error')}
                    />
                    <div className="flex items-center gap-3 my-2.5 sm:my-3">
                      <div className="flex-1 h-px bg-[#E4E1DC] dark:bg-[#2E2A27]" />
                      <span className="text-xs font-semibold text-[#6B6761] dark:text-[#A8A29E]">Or register with email/phone</span>
                      <div className="flex-1 h-px bg-[#E4E1DC] dark:bg-[#2E2A27]" />
                    </div>
                  </div>

                  <form onSubmit={handleSubmitRegisterForm} noValidate className="space-y-3.5">
                    {/* Full Name */}
                    <div>
                      <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#EAE7E1] mb-1.5">Full name</label>
                      <div className="relative">
                        <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${liveNameError ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                          <User size={18} />
                        </div>
                        <input                          type="text"                          name="name"
                          data-register-field="name"
                          aria-invalid={Boolean(liveNameError)}
                          maxLength="50"                          value={formData.name}                          onChange={handleChange}                          autoComplete="name"                          className={getFieldInputClasses(Boolean(liveNameError))}                          placeholder="Juan D. Cruz"                        />
                      </div>
                      {liveNameError && (
                        <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                          <AlertCircle size={14} className="shrink-0 mt-0.5" />
                          <span>{liveNameError}</span>
                        </p>
                      )}
                    </div>
                    {/* Barangay & TODA */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#EAE7E1] mb-1.5">Barangay</label>
                        <div className="relative">
                          <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10 ${fieldErrors.address ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                            <MapPin size={18} />
                          </div>
                          <select                            name="address"
                            data-register-field="address"
                            aria-invalid={Boolean(fieldErrors.address)}
                            value={formData.address}                            onChange={handleChange}                            className={getFieldSelectClasses(Boolean(fieldErrors.address), Boolean(formData.address))}
                          >
                            <option value="" disabled className="text-[#6B6761]">Select Barangay</option>
                            {GASAN_BARANGAYS.map((brgy) => (
                              <option key={brgy} value={brgy} className="text-[#1F1D1B] dark:text-[#F6F5F3]">
                                {brgy}
                              </option>
                            ))}
                          </select>
                          <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-[#6B6761] dark:text-[#A8A29E]">
                            <ChevronDown size={18} />
                          </div>
                        </div>
                        {fieldErrors.address && (
                          <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                            <AlertCircle size={14} className="shrink-0 mt-0.5" />
                            <span>{fieldErrors.address}</span>
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#EAE7E1] mb-1.5">TODA association</label>
                        <div className="relative">
                          <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10 ${liveTodaError ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                            <Building2 size={18} />
                          </div>
                          <select                            name="todaAssociation"
                            data-register-field="todaAssociation"
                            aria-invalid={Boolean(liveTodaError)}
                            value={formData.todaAssociation}                            onChange={handleChange}                            disabled={!formData.address}
                            className={getFieldSelectClasses(Boolean(liveTodaError), Boolean(formData.todaAssociation), 'disabled:opacity-60 disabled:cursor-not-allowed')}
                          >
                            <option value="" disabled className="text-[#6B6761]">
                              {!formData.address ? 'Select Barangay first' : `Select TODA (${availableTodas.length} available)`}
                            </option>
                            {availableTodas.map((toda) => (
                              <option key={toda} value={toda} className="text-[#1F1D1B] dark:text-[#F6F5F3]">
                                {toda}
                              </option>
                            ))}
                          </select>
                          <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-[#6B6761] dark:text-[#A8A29E]">
                            <ChevronDown size={18} />
                          </div>
                        </div>
                        {liveTodaError && (
                          <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                            <AlertCircle size={14} className="shrink-0 mt-0.5" />
                            <span>{liveTodaError}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Assigned Body Number (Required for Operator Registration) */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#EAE7E1]">
                          Assigned body number
                        </label>
                        <span className="text-[11px] font-semibold text-[#9E2A2B] dark:text-[#D4AF37]">
                          Required · TODA Masterlist
                        </span>
                      </div>
                      <div className="relative">
                        <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${liveBodyError ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                          <Hash size={18} />
                        </div>
                        <input                          type="text"                          name="bodyNumber"
                          data-register-field="bodyNumber"
                          aria-invalid={Boolean(liveBodyError)}
                          maxLength="20"                          value={formData.bodyNumber}                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            setTodaCheckResult(null);
                            setFormData(prev => ({ ...prev, bodyNumber: val }));
                            clearFieldError('bodyNumber', 'name');
                            if (error) setError('');
                          }}                          className={getFieldInputClasses(Boolean(liveBodyError), 'font-mono font-semibold tracking-wide uppercase placeholder:font-sans placeholder:normal-case placeholder:tracking-normal')}                          placeholder="e.g. GAS-001 or 042"                        />
                      </div>
                      {liveBodyError ? (
                        <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                          <AlertCircle size={14} className="shrink-0 mt-0.5" />
                          <span>{liveBodyError}</span>
                        </p>
                      ) : (
                        <p className="text-xs text-[#6B6761] dark:text-[#A8A29E] mt-1">
                          Ipasok ang opisyal na Body Number na nakatalaga sa inyong unit ayon sa TODA Masterlist.
                        </p>
                      )}
                    </div>

                    {/* Live TODA Roster Verification & Harang Notice */}
                    {formData.todaAssociation && formData.todaAssociation !== 'NON-TODA' && (
                      <div className="text-xs rounded-lg transition-all animate-fadeIn">
                        {isCheckingToda ? (
                          <div className="flex items-center gap-2 text-[#6B6761] dark:text-[#A8A29E] p-2.5 bg-[#F6F5F3] dark:bg-[#14110F] rounded-lg border border-[#E4E1DC] dark:border-[#2E2A27]">
                            <Loader2 size={13} className="animate-spin shrink-0 text-[#9E2A2B] dark:text-[#D4AF37]" />
                            <span>Kinukumpirma ang kombinasyon sa opisyal na masterlist ng {formData.todaAssociation}...</span>
                          </div>
                        ) : todaCheckResult ? (
                          <div className="space-y-1.5">
                            {todaCheckResult.verified ? (
                              <div className="flex items-start gap-2 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/50">
                                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                                <div>
                                  <span className="font-bold">Verified TODA Member: </span>
                                  <span>
                                    Pangalan <strong>"{todaCheckResult.matchedMember || formData.name}"</strong> ay opisyal na nakatala sa <strong>{formData.todaAssociation}</strong> (Body No. <strong className="font-mono">{todaCheckResult.matchedBodyNumber || formData.bodyNumber}</strong>).
                                  </span>
                                </div>
                              </div>
                            ) : todaCheckResult.status === 'incomplete_name' ? (
                              <div className="flex items-start justify-between gap-2 text-red-900 dark:text-red-200 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-lg border border-red-300 dark:border-red-800">
                                <div className="flex items-start gap-2">
                                  <ShieldAlert size={16} className="shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                                  <div>
                                    <span className="font-bold">Incomplete Full Name: </span>
                                    <span>{todaCheckResult.message}</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setLguAdvisoryModal({ isOpen: true, advisory: todaCheckResult.advisory, message: todaCheckResult.message })}
                                  className="text-[11px] font-bold text-red-700 dark:text-red-400 underline shrink-0 cursor-pointer"
                                >
                                  LGU Advisory →
                                </button>
                              </div>
                            ) : todaCheckResult.status === 'wrong_body_number' ? (
                              <div className="flex items-start justify-between gap-2 text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-lg border border-amber-300 dark:border-amber-800">
                                <div className="flex items-start gap-2">
                                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                                  <div>
                                    <span className="font-bold">Wrong Body Number: </span>
                                    <span>{todaCheckResult.message}</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setLguAdvisoryModal({ isOpen: true, advisory: todaCheckResult.advisory, message: todaCheckResult.message })}
                                  className="text-[11px] font-bold text-[#9E2A2B] dark:text-[#D4AF37] underline shrink-0 cursor-pointer"
                                >
                                  LGU Advisory →
                                </button>
                              </div>
                            ) : todaCheckResult.status === 'body_number_taken' ? (
                              <div className="flex items-start justify-between gap-2 text-red-900 dark:text-red-200 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-lg border border-red-300 dark:border-red-800">
                                <div className="flex items-start gap-2">
                                  <ShieldAlert size={16} className="shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                                  <div>
                                    <span className="font-bold">Name / Body Number Mismatch: </span>
                                    <span>{todaCheckResult.message} Suriin ang spelling ng inyong Full Name o ang inilagay na Body Number.</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setLguAdvisoryModal({ isOpen: true, advisory: todaCheckResult.advisory, message: todaCheckResult.message })}
                                  className="text-[11px] font-bold text-red-700 dark:text-red-400 underline shrink-0 cursor-pointer"
                                >
                                  LGU Advisory →
                                </button>
                              </div>
                            ) : todaCheckResult.status === 'not_in_roster' ? (
                              <div className="flex items-start justify-between gap-2 text-red-900 dark:text-red-200 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-lg border border-red-300 dark:border-red-800">
                                <div className="flex items-start gap-2">
                                  <ShieldAlert size={16} className="shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                                  <div>
                                    <span className="font-bold">Registration Harang: </span>
                                    <span>Hindi nakatala ang kombinasyon ng pangalan at Body Number sa masterlist ng {formData.todaAssociation}.</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setLguAdvisoryModal({ isOpen: true, advisory: todaCheckResult.advisory, message: todaCheckResult.message })}
                                  className="text-[11px] font-bold text-red-700 dark:text-red-400 underline shrink-0 cursor-pointer"
                                >
                                  View Official Advisory →
                                </button>
                              </div>
                            ) : todaCheckResult.status === 'no_roster_on_file' ? (
                              <div className="flex items-start justify-between gap-2 text-[#1F1D1B] dark:text-[#EAE7E1] bg-[#F6F5F3] dark:bg-[#14110F] p-2.5 rounded-lg border border-[#E4E1DC] dark:border-[#2E2A27]">
                                <div className="flex items-start gap-2">
                                  <Info size={16} className="shrink-0 mt-0.5 text-[#6B6761] dark:text-[#A8A29E]" />
                                  <div>
                                    <span className="font-bold">Pending Roster: </span>
                                    <span>{todaCheckResult.message}</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setLguAdvisoryModal({ isOpen: true, advisory: todaCheckResult.advisory, message: todaCheckResult.message })}
                                  className="text-[11px] font-bold text-[#9E2A2B] dark:text-[#D4AF37] underline shrink-0 cursor-pointer"
                                >
                                  Advisory →
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-start gap-2 text-[#6B6761] dark:text-[#A8A29E] bg-[#F6F5F3] dark:bg-[#14110F] p-2.5 rounded-lg border border-[#E4E1DC] dark:border-[#2E2A27]">
                                <Info size={16} className="shrink-0 mt-0.5 text-[#6B6761] dark:text-[#A8A29E]" />
                                <div>
                                  <span>{todaCheckResult.message || `Pakilagay ang inyong legal name at assigned body number para sa ${formData.todaAssociation}.`}</span>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : null}
                      </div>
                    )}

                    {/* Email or Phone Number */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#EAE7E1]">Email or phone number</label>
                        {isTypingPhone && (
                          <span className={`font-mono text-[11px] font-semibold tabular-nums ${typedPhoneDigits === 11 && formData.contact.startsWith('09') ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                            {typedPhoneDigits}/11 digits
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${fieldErrors.contact ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                          <Mail size={18} />
                        </div>
                        <input                          type="text"                          name="contact"
                          data-register-field="contact"
                          aria-invalid={Boolean(fieldErrors.contact)}
                          maxLength={60}
                          value={formData.contact}                          onChange={handleChange}                          autoComplete="username"
                          inputMode="email"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck="false"
                          className={getFieldInputClasses(Boolean(fieldErrors.contact))}                          placeholder="juan@gmail.com or 09123456789"                        />
                      </div>
                      {fieldErrors.contact ? (
                        <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                          <AlertCircle size={14} className="shrink-0 mt-0.5" />
                          <span>{fieldErrors.contact}</span>
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-[#6B6761] dark:text-[#A8A29E]">
                          Puwedeng magdagdag ng backup recovery contact mamaya sa Profile Settings.
                        </p>
                      )}
                    </div>

                    {/* Password & Confirm Password */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#EAE7E1] mb-1.5">Password</label>
                        <div className="relative">
                          <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${fieldErrors.password ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                            <Lock size={18} />
                          </div>
                          <input                            type={showPassword ? "text" : "password"}                            name="password"
                            data-register-field="password"
                            aria-invalid={Boolean(fieldErrors.password)}
                            value={formData.password}                            onChange={handleChange}                            onFocus={() => setIsPasswordFocused(true)}
                            onBlur={() => {
                              setIsPasswordFocused(false);
                              setPasswordBlurred(true);
                            }}
                            autoComplete="new-password"
                            className={getFieldInputClasses(Boolean(fieldErrors.password), 'pr-10')}                            placeholder="Enter password"                          />
                          <button                            type="button"                            onClick={() => setShowPassword(!showPassword)}                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6761] hover:text-[#9E2A2B] dark:text-[#A8A29E] dark:hover:text-[#D4AF37] cursor-pointer"
                            aria-label={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                        {fieldErrors.password && (
                          <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                            <AlertCircle size={14} className="shrink-0 mt-0.5" />
                            <span>{fieldErrors.password}</span>
                          </p>
                        )}

                        {/* MOBILE ONLY: Directly below Password field (Only shows when typing) */}
                        <div className="block sm:hidden mt-2">
                          {Boolean(formData.password && formData.password.length > 0) && (
                            <div className="bg-[#F6F5F3] dark:bg-[#14110F] border border-[#E4E1DC] dark:border-[#2E2A27] rounded-lg p-3 text-left space-y-2 shadow-sm transition-all animate-in fade-in slide-in-from-top-1 duration-150">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-[#1F1D1B] dark:text-[#F6F5F3]">
                                  Password Qualifications
                                </span>
                                <span className={`text-[11px] font-bold ${isPasswordQualified ? 'text-emerald-600' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                                  {isPasswordQualified ? '✓ All Met' : `${passwordRules.filter(r => r.met).length}/5 Met`}
                                </span>
                              </div>
                              <div className="grid grid-cols-1 gap-y-1.5">
                                {passwordRules.map((rule) => {
                                  const isMet = rule.met;
                                  const showRed = hasAttemptedSubmit || (passwordBlurred && formData.password);
                                  return (
                                    <div
                                      key={rule.id}
                                      className={`flex items-center gap-1.5 text-xs leading-tight transition-colors duration-200 ${
                                        isMet ? 'text-emerald-600 font-bold' : showRed ? 'text-red-500 font-semibold' : 'text-[#6B6761] dark:text-[#A8A29E] font-medium'
                                      }`}
                                    >
                                      {isMet ? (
                                        <Check size={13} className="shrink-0 stroke-[3] text-emerald-600" />
                                      ) : showRed ? (
                                        <X size={13} className="shrink-0 stroke-[2.5] text-red-500" />
                                      ) : (
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#E4E1DC] dark:bg-[#2E2A27] shrink-0 mx-1" />
                                      )}
                                      <span>{rule.label}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#EAE7E1] mb-1.5">Confirm password</label>
                        <div className="relative">
                          <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${(fieldErrors.confirmPassword || (formData.confirmPassword && formData.password !== formData.confirmPassword)) ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                            <Lock size={18} />
                          </div>
                          <input                            type={showConfirmPassword ? "text" : "password"}                            name="confirmPassword"
                            data-register-field="confirmPassword"
                            aria-invalid={Boolean(fieldErrors.confirmPassword || (formData.confirmPassword && formData.password !== formData.confirmPassword))}
                            value={formData.confirmPassword}                            onChange={handleChange}                            autoComplete="new-password"
                            className={getFieldInputClasses(Boolean(fieldErrors.confirmPassword || (formData.confirmPassword && formData.password !== formData.confirmPassword)), 'pr-10')}                            placeholder="Re-enter password"                          />
                          <button                            type="button"                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6761] hover:text-[#9E2A2B] dark:text-[#A8A29E] dark:hover:text-[#D4AF37] cursor-pointer"
                            aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                          >
                            {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>

                        {/* Password Mismatch / Missing Notice */}
                        {(fieldErrors.confirmPassword || (formData.confirmPassword && formData.password !== formData.confirmPassword)) && (
                          <p role="alert" className="flex items-start gap-1.5 text-xs text-[#B91C1C] dark:text-red-400 font-semibold mt-1.5 leading-snug">
                            <AlertCircle size={14} className="shrink-0 mt-0.5" />
                            <span>{fieldErrors.confirmPassword || 'Hindi magkapareho ang password.'}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* DESKTOP ONLY: Full-width below the two-column row (Only shows when typing) */}
                    {Boolean(formData.password && formData.password.length > 0) && (
                      <div className="hidden sm:block">
                        <div className="bg-[#F6F5F3] dark:bg-[#14110F] border border-[#E4E1DC] dark:border-[#2E2A27] rounded-lg p-3 text-left space-y-2 shadow-sm transition-all animate-in fade-in slide-in-from-top-1 duration-150">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[#1F1D1B] dark:text-[#F6F5F3]">
                              Password Qualifications
                            </span>
                            <span className={`text-[11px] font-bold ${isPasswordQualified ? 'text-emerald-600' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                              {isPasswordQualified ? '✓ All Met' : `${passwordRules.filter(r => r.met).length}/5 Met`}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2 gap-y-1.5">
                            {passwordRules.map((rule) => {
                              const isMet = rule.met;
                              const showRed = hasAttemptedSubmit || (passwordBlurred && formData.password);
                              return (
                                <div
                                  key={rule.id}
                                  className={`flex items-center gap-1.5 text-xs sm:text-[13px] leading-tight transition-colors duration-200 ${
                                    isMet ? 'text-emerald-600 font-bold' : showRed ? 'text-red-500 font-semibold' : 'text-[#6B6761] dark:text-[#A8A29E] font-medium'
                                  }`}
                                >
                                  {isMet ? (
                                    <Check size={13} className="shrink-0 stroke-[3] text-emerald-600" />
                                  ) : showRed ? (
                                    <X size={13} className="shrink-0 stroke-[2.5] text-red-500" />
                                  ) : (
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#E4E1DC] dark:bg-[#2E2A27] shrink-0 mx-1" />
                                  )}
                                  <span>{rule.label}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Terms Checkbox */}
                    <div>
                      <div className={`flex items-center gap-3 min-h-[44px] px-2.5 py-1.5 rounded-lg border transition-colors ${fieldErrors.terms ? 'border-[#B91C1C] dark:border-red-500 bg-red-50/40 dark:bg-red-950/20' : 'border-transparent'}`}>
                        <input                          type="checkbox"                          id="terms"
                          data-register-field="terms"
                          checked={termsAccepted}                          onChange={() => {
                            setTermsAccepted(!termsAccepted);
                            clearFieldError('terms');
                            if (error) setError('');
                          }}                          className="w-5 h-5 rounded-md accent-[#9E2A2B] cursor-pointer shrink-0"
                        />
                        <label htmlFor="terms" className="text-sm text-[#6B6761] dark:text-[#A8A29E] leading-snug cursor-pointer font-medium select-none">
                          I accept the{' '}
                          <button                            type="button"                            onClick={(e) => {                              e.preventDefault();                              e.stopPropagation();                              setShowTermsModal(true);                            }}                            className="font-bold text-[#9E2A2B] dark:text-[#D4AF37] hover:underline focus:outline-none cursor-pointer"
                          >
                            Terms &amp; Privacy Policy
                          </button>.
                        </label>
                      </div>
                      {fieldErrors.terms && (
                        <p role="alert" className="mt-1 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                          <AlertCircle size={14} className="shrink-0 mt-0.5" />
                          <span>{fieldErrors.terms}</span>
                        </p>
                      )}
                    </div>
                    {/* Submit CTA */}
                    <div className="pt-2">
                      <button                        type="submit"                        disabled={isLoading || isCheckingToda}
                        className="w-full flex items-center justify-center gap-2 bg-[#9E2A2B] hover:bg-[#7A1B22] text-white py-3 rounded-lg text-base font-bold shadow-sm active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer min-h-[46px]"
                      >
                        {isLoading ? (
                          <>
                            <Loader2 size={18} className="animate-spin motion-reduce:animate-none" />
                            <span>Sending code...</span>
                          </>
                        ) : isCheckingToda ? (
                          <>
                            <Loader2 size={18} className="animate-spin motion-reduce:animate-none" />
                            <span>Verifying TODA roster...</span>
                          </>
                        ) : (
                          <>
                            <UserPlus size={18} /> Continue to Verification
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  {/* BOTTOM LINKS */}
                  <div className="mt-3 pt-2.5 border-t border-[#E4E1DC] dark:border-[#2E2A27] text-center">
                    <p className="text-sm text-[#6B6761] dark:text-[#A8A29E] font-medium">
                      Already have an account?{' '}
                      <Link to="/login" className="font-bold text-[#9E2A2B] dark:text-[#D4AF37] hover:underline">
                        Log In
                      </Link>
                    </p>
                  </div>
                </>
              )}

              {step === 2 && (
                <form onSubmit={handleVerifyOTP} className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-[#1F1D1B] dark:text-[#EAE7E1] normal-case mb-2 text-center">
                      Enter 6-digit code
                    </label>
                    <input                      type="text"                      maxLength="6"                      value={otpCode}                      onChange={(e) => setOtpCode(e.target.value)}                      required                      className="w-full bg-[#F6F5F3] dark:bg-[#14110F] border border-[#E4E1DC] dark:border-[#2E2A27] rounded-lg px-3 py-2.5 text-center text-2xl font-extrabold tabular-nums text-[#1F1D1B] dark:text-[#F6F5F3] tracking-[0.3em] font-mono outline-none focus:outline-none focus:bg-white dark:focus:bg-[#1C1917] focus:border-[#9E2A2B] focus:ring-1 focus:ring-[#9E2A2B] shadow-inner"                      placeholder="000000"                    />
                  </div>
                  <button                    type="submit"                    disabled={isLoading}
                    className="w-full flex items-center justify-center gap-2 bg-[#9E2A2B] hover:bg-[#7A1B22] text-white py-3 rounded-lg text-sm font-bold shadow-sm active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer min-h-[46px]"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 size={16} className="animate-spin motion-reduce:animate-none" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={16} />
                        <span>Verify and Register</span>
                      </>
                    )}
                  </button>
                  <div className="flex items-center justify-between pt-2">
                    <button                      type="button"                      onClick={() => handleResendOTP()}                      disabled={resendCooldown > 0 || isLoading}
                      className="text-xs font-bold text-[#9E2A2B] dark:text-[#D4AF37] hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                    >
                      {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Code'}
                    </button>
                    <button                      type="button"                      onClick={() => setStep(1)}                      className="text-xs font-bold text-[#6B6761] dark:text-[#A8A29E] hover:text-[#9E2A2B] dark:hover:text-[#D4AF37] transition-colors cursor-pointer"
                    >
                      ← Change Info
                    </button>
                  </div>

                  {/* Primary Contact Ownership Notice */}
                  <div className="mt-3 p-3.5 rounded-lg border border-[#E4E1DC] dark:border-[#2E2A27] bg-[#F6F5F3]/80 dark:bg-[#14110F]/80">
                    <p className="text-xs text-[#6B6761] dark:text-[#A8A29E] font-medium leading-relaxed">
                      Ang verification code ay ipinadala sa inyong Primary Contact (<strong className="text-[#1F1D1B] dark:text-[#F6F5F3]">{formData.contact}</strong>). Pagkatapos mag-verify, puwede kayong magdagdag ng recovery phone o email sa Profile Settings.
                    </p>
                  </div>
                </form>
              )}

            </div>
          </div>
        </main>
      </div>

      {/* Streamlined Google Onboarding Modal (Quick 5-Second Setup) */}
      <GoogleOnboardingModal
        isOpen={showGoogleOnboarding}
        onClose={() => {
          setShowGoogleOnboarding(false);
          setGoogleOnboardingProfile(null);
        }}
        googleProfile={googleOnboardingProfile}
        onSuccess={handleAuthSuccess}
      />

      {/* Terms & Privacy Policy Modal */}
      <TermsPolicyModal        isOpen={showTermsModal}
        onClose={() => setShowTermsModal(false)}
        onAccept={() => setTermsAccepted(true)}
        defaultLang="en"
      />

      {/* Official LGU Advisory Notice Modal (Mandatory Roster Registration Harang) */}
      <LguAdvisoryModal
        isOpen={lguAdvisoryModal.isOpen}
        onClose={() => setLguAdvisoryModal({ isOpen: false, advisory: null, message: '' })}
        advisory={lguAdvisoryModal.advisory}
        message={lguAdvisoryModal.message}
        applicantData={{
          fullName: formData.name,
          todaAssociation: formData.todaAssociation,
          bodyNumber: formData.bodyNumber
        }}
      />

      {/* SHARED FULL-WIDTH FOOTER */}
      <AuthFooter />

    </div>
  );
};

export default Register;

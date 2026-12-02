import React, { useState, useEffect } from 'react';
import { GASAN_BARANGAYS, TODA_LIST, getTodasForBarangay } from '../utils/constants';
import { resilientApiFetch } from '../utils/googleAuthUtils';
import { sanitizeMobileInput, normalizePhMobile, getContactValidationError } from '../utils/contactValidation';
import { extractNameTokens } from '../utils/nameMatcher';
import TermsPolicyModal from './common/TermsPolicyModal';
import LguAdvisoryModal from './common/LguAdvisoryModal';
import { 
  Loader2, X, User, Mail, Phone, MapPin, Building2, ShieldCheck, ChevronDown,
  CheckCircle2, AlertTriangle, AlertCircle, Info, Hash, ShieldAlert
} from 'lucide-react';

const GoogleOnboardingModal = ({ isOpen, onClose, googleProfile, onSuccess }) => {
  const [editableName, setEditableName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [selectedBarangay, setSelectedBarangay] = useState('');
  const [selectedToda, setSelectedToda] = useState('');
  const [bodyNumber, setBodyNumber] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  // Official LGU Advisory Notice Modal (Registration Harang)
  const [lguAdvisoryModal, setLguAdvisoryModal] = useState({
    isOpen: false,
    advisory: null,
    message: ''
  });

  // Live TODA Roster Membership Status Check
  const [todaCheckResult, setTodaCheckResult] = useState(null);
  const [isCheckingToda, setIsCheckingToda] = useState(false);

  useEffect(() => {
    if (isOpen && googleProfile) {
      setError('');
      setFieldErrors({});
      const initialName = (googleProfile.name || googleProfile.fullName || '').trim();
      setEditableName(initialName);
      setPhoneNumber(normalizePhMobile(googleProfile.phoneNumber || googleProfile.phone || ''));
      setSelectedBarangay('');
      setSelectedToda('');
      setBodyNumber('');
      setTermsAccepted(false);
      setTodaCheckResult(null);
      setIsCheckingToda(false);
      setLguAdvisoryModal({ isOpen: false, advisory: null, message: '' });
    }
  }, [isOpen, googleProfile]);

  useEffect(() => {
    if (!selectedToda || selectedToda === 'NON-TODA') {
      setTodaCheckResult(null);
      setIsCheckingToda(false);
      return;
    }

    if (!editableName || !bodyNumber) {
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
            fullName: editableName,
            todaAssociation: selectedToda,
            bodyNumber: bodyNumber
          })
        });
        const data = await res.json();
        if (!cancelled) {
          setTodaCheckResult(data);
        }
      } catch (e) {
        if (!cancelled && e?.name !== 'AbortError') {
          console.error('TODA check error in Google onboarding:', e);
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
  }, [selectedToda, editableName, bodyNumber]);

  if (!isOpen || !googleProfile) return null;

  const email = (googleProfile.email || '').trim().toLowerCase();
  const picture = googleProfile.picture || '';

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading || isCheckingToda) return;
    setError('');

    const nextFieldErrors = {};

    const trimmedName = (editableName || '').trim();
    if (!trimmedName || trimmedName.length < 2) {
      nextFieldErrors.name = 'Full legal name is required (at least 2 characters).';
    } else if (extractNameTokens(trimmedName).length < 2) {
      nextFieldErrors.name = 'Incomplete name: please enter both your First Name and Surname as listed in the TODA Masterlist.';
    }

    let formattedPhone = '';
    const trimmedPhone = (phoneNumber || '').trim();
    if (trimmedPhone) {
      const phoneErr = getContactValidationError(trimmedPhone, { allowEmail: false, optional: true });
      if (phoneErr) {
        nextFieldErrors.phone = phoneErr;
      } else {
        formattedPhone = normalizePhMobile(trimmedPhone);
      }
    }

    if (!selectedBarangay) {
      nextFieldErrors.address = 'Please select your Barangay in Gasan.';
    }

    if (!selectedToda || selectedToda === 'NON-TODA') {
      nextFieldErrors.todaAssociation = 'Please select an accredited TODA Association.';
    }

    if (!bodyNumber || !bodyNumber.trim()) {
      nextFieldErrors.bodyNumber = 'Assigned Body Number from your TODA Masterlist is required.';
    }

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

    if (!termsAccepted) {
      nextFieldErrors.terms = 'Please accept the Terms & Privacy Policy to complete setup.';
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
        phone: 'Mobile Number',
        address: 'Barangay',
        todaAssociation: 'TODA Association',
        bodyNumber: 'Assigned Body Number',
        terms: 'Terms & Privacy Policy'
      };
      const errorKeys = Object.keys(nextFieldErrors);
      if (errorKeys.length === 1) {
        setError(`${fieldLabels[errorKeys[0]]}: ${nextFieldErrors[errorKeys[0]]}`);
      } else {
        setError(`Please correct the highlighted fields: ${errorKeys.map((k) => fieldLabels[k]).join(', ')}.`);
      }
      return;
    }

    setFieldErrors({});
    setIsLoading(true);

    const payload = {
      email,
      onboardingToken: googleProfile.onboardingToken || undefined,
      idToken: googleProfile.idToken || googleProfile.credential || undefined,
      credential: googleProfile.credential || googleProfile.idToken || undefined,
      accessToken: googleProfile.accessToken || undefined,
      googleProfile: {
        email,
      onboardingToken: googleProfile.onboardingToken || undefined,
        name: editableName.trim(),
        picture,
        googleId: googleProfile.googleId || ''
      },
      onboardingData: {
        fullName: editableName.trim(),
        name: editableName.trim(),
        address: selectedBarangay.trim(),
        todaAssociation: selectedToda.trim(),
        bodyNumber: bodyNumber.trim().toUpperCase(),
        email,
        onboardingToken: googleProfile.onboardingToken || undefined,
        contact: email,
        emergencyContact: formattedPhone || undefined,
        phone: formattedPhone || undefined,
        role: 'operator'
      }
    };

    try {
      const res = await resilientApiFetch('/api/v1/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 403 && data.advisory) {
          setLguAdvisoryModal({
            isOpen: true,
            advisory: data.advisory,
            message: data.message || 'Hindi nakatala sa opisyal na TODA Masterlist.'
          });
          return;
        }
        let msg = data.message || data.error || 'Failed to complete registration.';
        if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
          msg = data.errors.map(err => err.message).filter(Boolean).join('. ');
        }
        setError(msg.toUpperCase());
        return;
      }

      if (data.token) {
        onSuccess(data);
      } else {
        setError('UNEXPECTED SERVER RESPONSE. PLEASE TRY AGAIN.');
      }
    } catch {
      setError('CANNOT CONNECT TO SERVER. PLEASE CHECK YOUR NETWORK.');
    } finally {
      setIsLoading(false);
    }
  };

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

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-onboarding-title"
    >
      {/* Centered Modal Card */}
      <div className="relative w-full max-w-[440px] max-h-[92vh] overflow-y-auto bg-white dark:bg-[#1C1917] rounded-xl shadow-xl border border-[#E4E1DC] dark:border-[#2E2A27] flex flex-col animate-in zoom-in-95 duration-200">
        
        {/* Top Maroon Accent Ribbon */}
        <div className="h-1 w-full bg-[#9E2A2B]" />

        {/* Modal Header */}
        <div className="p-5 pb-2 relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 p-1.5 rounded-lg text-[#6B6761] dark:text-[#A8A29E] hover:text-[#1F1D1B] dark:hover:text-[#F6F5F3] hover:bg-[#F6F5F3] dark:hover:bg-[#14110F] transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
            aria-label="Close setup modal"
          >
            <X size={18} />
          </button>

          <div className="flex items-center gap-2.5 mb-2 pr-8">
            <div className="w-8 h-8 rounded-lg bg-[#9E2A2B]/10 border border-[#9E2A2B]/20 flex items-center justify-center p-1 shrink-0">
              <img src="/gasan-logo.png" alt="Gasan Official Seal" className="w-full h-full object-contain" />
            </div>
            <h2 id="google-onboarding-title" className="text-base sm:text-lg font-extrabold text-[#1F1D1B] dark:text-[#F6F5F3] leading-tight tracking-[-0.02em]">
              Complete Registration
            </h2>
          </div>

          {/* Step Indicator & Intro */}
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 text-[11px] font-bold border border-amber-200 dark:border-amber-800/60">
              Step 2 of 2
            </span>
            <p className="text-xs text-[#6B6761] dark:text-[#A8A29E] font-medium">
              Almost done! Piliin ang Barangay at TODA mo.
            </p>
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div role="alert" className="mx-5 mt-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-[#B91C1C] dark:text-red-400 text-xs font-bold rounded-lg p-2.5 text-center shadow-sm animate-shake">
            <p>{error}</p>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-3.5">
          
          {/* Editable Full Name */}
          <div>
            <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#F6F5F3] mb-1.5">
              Full name <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${liveNameError ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                <User size={18} />
              </div>
              <input
                type="text"
                name="fullName"
                aria-invalid={Boolean(liveNameError)}
                value={editableName}
                onChange={(e) => {
                  setTodaCheckResult(null);
                  setEditableName(e.target.value);
                  clearFieldError('name', 'bodyNumber');
                  if (error) setError('');
                }}
                maxLength={50}
                className={getFieldInputClasses(Boolean(liveNameError))}
                placeholder="Juan D. Cruz"
              />
            </div>
            {liveNameError && (
              <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{liveNameError}</span>
              </p>
            )}
          </div>

          {/* Read-Only Google Email */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#F6F5F3]">
                Google account email
              </label>
              <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck size={13} /> Verified
              </span>
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#6B6761] dark:text-[#A8A29E]">
                <Mail size={18} />
              </div>
              <input
                type="text"
                value={email}
                readOnly
                disabled
                className="w-full pl-10 pr-3.5 h-[46px] sm:h-[48px] rounded-lg border border-[#E4E1DC] dark:border-[#2E2A27] bg-[#F6F5F3] dark:bg-[#14110F] text-base sm:text-sm text-[#6B6761] dark:text-[#A8A29E] font-medium cursor-not-allowed select-none"
              />
            </div>
          </div>

          {/* Optional Mobile / Emergency Contact */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#F6F5F3]">
                Optional mobile / emergency contact
              </label>
              <span className="text-[11px] font-semibold text-[#6B6761] dark:text-[#A8A29E] bg-[#F6F5F3] dark:bg-[#14110F] px-2 py-0.5 rounded border border-[#E4E1DC] dark:border-[#2E2A27]">
                Optional
              </span>
            </div>
            <div className="relative">
              <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${fieldErrors.phone ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                <Phone size={18} />
              </div>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                aria-invalid={Boolean(fieldErrors.phone)}
                value={phoneNumber}
                onChange={(e) => {
                  setPhoneNumber(sanitizeMobileInput(e.target.value));
                  clearFieldError('phone');
                  if (error) setError('');
                }}
                maxLength={11}
                className={getFieldInputClasses(Boolean(fieldErrors.phone))}
                placeholder="09123456789 (Optional)"
              />
            </div>
            {fieldErrors.phone ? (
              <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{fieldErrors.phone}</span>
              </p>
            ) : (
              <p className="text-[11px] text-[#6B6761] dark:text-[#A8A29E] mt-1">
                Saved as your emergency contact for official notices. Your verified Google email remains your primary login.
              </p>
            )}
          </div>

          {/* Barangay Dropdown */}
          <div>
            <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#F6F5F3] mb-1.5">
              Barangay <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10 ${fieldErrors.address ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                <MapPin size={18} />
              </div>
              <select
                aria-invalid={Boolean(fieldErrors.address)}
                value={selectedBarangay}
                onChange={(e) => {
                  const newBrgy = e.target.value;
                  setSelectedBarangay(newBrgy);
                  const valid = getTodasForBarangay(newBrgy);
                  if (!valid.includes(selectedToda)) {
                    setTodaCheckResult(null);
                    setSelectedToda('');
                  }
                  clearFieldError('address', 'todaAssociation', 'bodyNumber');
                  if (error) setError('');
                }}
                className={getFieldSelectClasses(Boolean(fieldErrors.address), Boolean(selectedBarangay))}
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

          {/* TODA Dropdown */}
          <div>
            <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#F6F5F3] mb-1.5">
              TODA association <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none z-10 ${liveTodaError ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                <Building2 size={18} />
              </div>
              <select
                aria-invalid={Boolean(liveTodaError)}
                value={selectedToda}
                onChange={(e) => {
                  setTodaCheckResult(null);
                  setSelectedToda(e.target.value);
                  clearFieldError('todaAssociation', 'bodyNumber');
                  if (error) setError('');
                }}
                disabled={!selectedBarangay}
                className={getFieldSelectClasses(Boolean(liveTodaError), Boolean(selectedToda), 'disabled:opacity-60 disabled:cursor-not-allowed')}
              >
                <option value="" disabled className="text-[#6B6761]">
                  {!selectedBarangay ? 'Select Barangay first' : `Select TODA (${getTodasForBarangay(selectedBarangay).length} available)`}
                </option>
                {getTodasForBarangay(selectedBarangay).map((toda) => (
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

          {/* Assigned Body Number */}
          <div>
            <label className="block text-[13px] font-semibold text-[#1F1D1B] dark:text-[#F6F5F3] mb-1.5">
              Assigned body number <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${liveBodyError ? 'text-[#B91C1C] dark:text-red-400' : 'text-[#6B6761] dark:text-[#A8A29E]'}`}>
                <Hash size={18} />
              </div>
              <input
                type="text"
                name="bodyNumber"
                aria-invalid={Boolean(liveBodyError)}
                value={bodyNumber}
                onChange={(e) => {
                  setTodaCheckResult(null);
                  setBodyNumber(e.target.value.toUpperCase());
                  clearFieldError('bodyNumber', 'name');
                  if (error) setError('');
                }}
                maxLength={20}
                className={getFieldInputClasses(Boolean(liveBodyError), 'font-mono font-semibold tracking-wide uppercase placeholder:font-sans placeholder:normal-case placeholder:tracking-normal')}
                placeholder="hal. GAS-001 o 042"
              />
            </div>
            {liveBodyError ? (
              <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-red-400 leading-snug">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{liveBodyError}</span>
              </p>
            ) : (
              <p className="text-[11px] text-[#6B6761] dark:text-[#A8A29E] mt-1 font-medium">
                Ipasok ang opisyal na Body Number na nakatalaga sa inyong unit ayon sa TODA Masterlist.
              </p>
            )}
          </div>

          {/* Live TODA Roster Verification & Harang Notice */}
          {selectedToda && selectedToda !== 'NON-TODA' && (
            <div className="text-xs rounded-lg transition-all animate-fadeIn">
              {isCheckingToda ? (
                <div className="flex items-center gap-2 text-[#6B6761] dark:text-[#A8A29E] p-2.5 bg-[#F6F5F3] dark:bg-[#14110F] rounded-lg border border-[#E4E1DC] dark:border-[#2E2A27]">
                  <Loader2 size={13} className="animate-spin shrink-0 text-[#9E2A2B] dark:text-[#D4AF37]" />
                  <span>Kinukumpirma ang kombinasyon sa opisyal na masterlist ng {selectedToda}...</span>
                </div>
              ) : todaCheckResult ? (
                <div className="space-y-1.5">
                  {todaCheckResult.verified ? (
                    <div className="flex items-start gap-2 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/50">
                      <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <span className="font-bold">Verified TODA Member: </span>
                        <span>
                          Pangalan <strong>"{todaCheckResult.matchedMember || editableName}"</strong> ay opisyal na nakatala sa <strong>{selectedToda}</strong> (Body No. <strong className="font-mono">{todaCheckResult.matchedBodyNumber || bodyNumber}</strong>).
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
                          <span>Hindi nakatala ang kombinasyon ng pangalan at Body Number sa masterlist ng {selectedToda}.</span>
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
                    <div className="flex items-start justify-between gap-2 text-[#1F1D1B] dark:text-[#F6F5F3] bg-[#F6F5F3] dark:bg-[#14110F] p-2.5 rounded-lg border border-[#E4E1DC] dark:border-[#2E2A27]">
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
                        <span>{todaCheckResult.message || `Pakilagay ang inyong legal name at assigned body number para sa ${selectedToda}.`}</span>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {/* Terms & Privacy Policy Checkbox */}
          <div>
            <div className={`flex items-center gap-3 min-h-[44px] px-2.5 py-1.5 rounded-lg border transition-colors ${fieldErrors.terms ? 'border-[#B91C1C] dark:border-red-500 bg-red-50/40 dark:bg-red-950/20' : 'border-transparent'}`}>
              <input
                type="checkbox"
                id="google-onboarding-terms"
                checked={termsAccepted}
                onChange={(e) => {
                  setTermsAccepted(e.target.checked);
                  clearFieldError('terms');
                  if (error) setError('');
                }}
                className="w-5 h-5 rounded-md accent-[#9E2A2B] cursor-pointer shrink-0"
              />
              <label
                htmlFor="google-onboarding-terms"
                className="text-xs sm:text-sm text-[#6B6761] dark:text-[#A8A29E] leading-snug cursor-pointer font-medium select-none"
              >
                I accept the{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowTermsModal(true);
                  }}
                  className="font-bold text-[#9E2A2B] dark:text-[#D4AF37] hover:underline cursor-pointer focus:outline-none"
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

          {/* Action Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isLoading || isCheckingToda}
              className="w-full flex items-center justify-center gap-2 bg-[#9E2A2B] hover:bg-[#7A1B22] text-white py-3 rounded-lg text-base font-bold shadow-sm active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer min-h-[44px]"
            >
              {isLoading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Activating Account...</span>
                </>
              ) : isCheckingToda ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Verifying TODA Roster...</span>
                </>
              ) : (
                <span>Complete Registration</span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Embedded Terms & Privacy Policy Modal */}
      <TermsPolicyModal
        isOpen={showTermsModal}
        onClose={() => setShowTermsModal(false)}
        onAccept={() => {
          setTermsAccepted(true);
          setShowTermsModal(false);
        }}
        defaultLang="en"
        showAcceptButton={true}
      />

      {/* Official LGU Advisory Notice Modal (Mandatory Roster Registration Harang) */}
      <LguAdvisoryModal
        isOpen={lguAdvisoryModal.isOpen}
        onClose={() => setLguAdvisoryModal({ isOpen: false, advisory: null, message: '' })}
        advisory={lguAdvisoryModal.advisory}
        message={lguAdvisoryModal.message}
        applicantData={{
          fullName: editableName,
          todaAssociation: selectedToda,
          bodyNumber: bodyNumber
        }}
      />
    </div>
  );
};

export default GoogleOnboardingModal;

import React, { useState, useEffect, useRef, useMemo } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { getWhatsAppUrl, openWhatsAppChat, WHATSAPP_TAB_NAME, generateWhatsAppMessage, renderWhatsAppTemplate, whatsAppToHtml } from "../utils/whatsapp";
import { useWhatsAppBar } from "../context/WhatsAppBarContext";
import { useEmailBar } from "../context/EmailBarContext";
import { useCallStatus } from "../context/CallStatusContext";
import CourseSelector from "../components/CourseSelector";
import AiLeadUpdater from "../components/AiLeadUpdater";
import { syncToOfficialCrm, CRM_POPUP_COLUMNS, mapQualityToOfficial } from "../utils/officialCrmSync";

export default function LeadDetail({ onDataChange }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { initiateCall } = useCallStatus();

  const [lead, setLead] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Live ticker for time remaining countdown (ticks every 15s)
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  // New Comment Form
  const [commentText, setCommentText] = useState("");
  const [selectedOutcome, setSelectedOutcome] = useState("Connected — Interested");
  const [addingComment, setAddingComment] = useState(false);
  const [syncCommentToOfficial, setSyncCommentToOfficial] = useState(true);

  // Manual 13-Field Official CRM Sync Modal
  const [showOfficialSyncModal, setShowOfficialSyncModal] = useState(false);
  const [officialForm, setOfficialForm] = useState({});
  const [officialChecked, setOfficialChecked] = useState({});
  const [syncingOfficial, setSyncingOfficial] = useState(false);

  // AI WhatsApp Message Composer Modal
  const [showAiWaModal, setShowAiWaModal] = useState(false);
  const [aiWaLoading, setAiWaLoading] = useState(false);
  const [aiWaDraft, setAiWaDraft] = useState("");
  const [aiWaError, setAiWaError] = useState("");
  const [aiWaInstruction, setAiWaInstruction] = useState("");

  const handleOpenAiWhatsApp = async (customInstruction = "") => {
    if (!lead) return;
    const isRefine = typeof customInstruction === "string" && customInstruction.trim().length > 0;
    setShowAiWaModal(true);
    setAiWaLoading(true);
    setAiWaError("");
    if (!isRefine) {
      setAiWaDraft("");
      setAiWaInstruction("");
    }
    try {
      const res = await axios.post(`/api/leads/${lead._id}/ai-whatsapp-draft`, {
        instruction: isRefine ? customInstruction.trim() : "",
        currentDraft: isRefine ? aiWaDraft : ""
      });
      if (res.data && res.data.success && res.data.message) {
        setAiWaDraft(res.data.message);
        if (isRefine) setAiWaInstruction("");
      } else {
        setAiWaError("AI could not generate a draft. Please try again.");
      }
    } catch (err) {
      setAiWaError(err.response?.data?.message || err.message || "Failed to generate AI WhatsApp message.");
    } finally {
      setAiWaLoading(false);
    }
  };

  const openOfficialSyncModal = () => {
    if (!lead) return;
    const datePart = lead.followUpDate ? String(lead.followUpDate).split("T")[0] : "";
    const timePart = lead.followUpTime ? String(lead.followUpTime).slice(0, 5) : "11:00";
    setOfficialForm({
      name: lead.name || "",
      email: lead.email || "",
      alt_email: "",
      countryCode: "+91",
      mobile: lead.phone || "",
      alt_mobile: lead.alternatePhone || "",
      course: lead.enrolledCourses?.[0]?.courseName || lead.courseName || "",
      language: "English",
      lead_quality: mapQualityToOfficial(lead.quality) || "Warm",
      painarea: "Need Followup",
      upselling_opportunity: "",
      followuptime: datePart ? `${datePart} ${timePart}` : "",
      description: lead.reminderNote || ""
    });
    setOfficialChecked({
      lead_quality: true,
      painarea: true,
      followuptime: Boolean(datePart),
      description: Boolean(lead.reminderNote)
    });
    setShowOfficialSyncModal(true);
  };

  const handleManualOfficialSync = async () => {
    if (!lead?.leadId) return;
    const payload = {};
    CRM_POPUP_COLUMNS.forEach(({ key }) => {
      if (officialChecked[key] && officialForm[key] && String(officialForm[key]).trim()) {
        payload[key] = String(officialForm[key]).trim();
      }
    });
    if (Object.keys(payload).length === 0) {
      alert("Please tick at least one field with a value to sync.");
      return;
    }
    try {
      setSyncingOfficial(true);
      await syncToOfficialCrm(lead.leadId, payload);
      showToast(`🔄 Synced ${Object.keys(payload).length} field(s) to Official CRM!`);
      setShowOfficialSyncModal(false);
    } catch (err) {
      alert("Sync failed: " + err.message);
    } finally {
      setSyncingOfficial(false);
    }
  };

  // Post-Call Follow-up Scheduler inside interaction section
  const [showFollowUpPrompt, setShowFollowUpPrompt] = useState(false);
  const [schedDate, setSchedDate] = useState("");
  const [schedTime, setSchedTime] = useState("11:00");
  const [schedNextAction, setSchedNextAction] = useState("");
  const [scheduling, setScheduling] = useState(false);

  // Inline Comment Editing
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editCommentText, setEditCommentText] = useState("");
  const [editCommentOutcome, setEditCommentOutcome] = useState("");
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);

  // Delete Comment Confirmation
  const [commentToDelete, setCommentToDelete] = useState(null);
  const [deletingComment, setDeletingComment] = useState(false);

  // Quick Reschedule Popover
  const [showRescheduleModal, setShowRescheduleModal] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");
  const [savingReschedule, setSavingReschedule] = useState(false);

  // Delete Lead Modal
  const [showDeleteLeadModal, setShowDeleteLeadModal] = useState(false);
  const [deletingLead, setDeletingLead] = useState(false);

  // WhatsApp quick templates popover & WhatsApp Bar
  const [showWaMenu, setShowWaMenu] = useState(false);
  const [waSearchTerm, setWaSearchTerm] = useState("");
  const [waSelectedCategory, setWaSelectedCategory] = useState("All");
  const waMenuRef = useRef(null);
  const waSearchInputRef = useRef(null);
  const { openWhatsAppBar, templates } = useWhatsAppBar();
  const { openEmailBar, templates: emailTemplates } = useEmailBar();

  // Auto-focus search input when WhatsApp dropdown opens; reset filter on close
  useEffect(() => {
    if (showWaMenu) {
      setTimeout(() => {
        if (waSearchInputRef.current) waSearchInputRef.current.focus();
      }, 50);
    } else {
      setWaSearchTerm("");
      setWaSelectedCategory("All");
    }
  }, [showWaMenu]);

  // Click outside and Escape key to close WhatsApp dropdown
  useEffect(() => {
    if (!showWaMenu) return;
    const handleClickOutside = (e) => {
      if (waMenuRef.current && !waMenuRef.current.contains(e.target)) {
        setShowWaMenu(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setShowWaMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showWaMenu]);

  // Extract all distinct categories dynamically from templates
  const availableWaCategories = useMemo(() => {
    const cats = new Set();
    (templates || []).forEach((t) => {
      if (t.category && t.category.trim()) {
        cats.add(t.category.trim());
      }
    });
    return ["All", ...Array.from(cats)];
  }, [templates]);

  // Filter templates by selected category and search keyword
  const filteredWaTemplates = useMemo(() => {
    let list = templates || [];
    if (waSelectedCategory !== "All") {
      list = list.filter(
        (t) => (t.category || "General").toLowerCase() === waSelectedCategory.toLowerCase()
      );
    }
    if (waSearchTerm.trim()) {
      const q = waSearchTerm.toLowerCase().trim();
      list = list.filter((t) => {
        const titleMatch = (t.title || "").toLowerCase().includes(q);
        const catMatch = (t.category || "").toLowerCase().includes(q);
        const msgMatch = (t.message || "").toLowerCase().includes(q);
        return titleMatch || catMatch || msgMatch;
      });
    }
    return list;
  }, [templates, waSelectedCategory, waSearchTerm]);

  const getWaCategoryBadgeStyle = (category) => {
    const cat = (category || "").toLowerCase();
    if (cat.includes("greeting")) return { bg: "rgba(37, 99, 235, 0.12)", color: "#2563eb" };
    if (cat.includes("follow")) return { bg: "rgba(217, 119, 6, 0.12)", color: "#d97706" };
    if (cat.includes("syllabus") || cat.includes("fee")) return { bg: "rgba(79, 70, 229, 0.12)", color: "#4f46e5" };
    if (cat.includes("offer") || cat.includes("scholarship")) return { bg: "rgba(225, 29, 72, 0.12)", color: "#e11d48" };
    if (cat.includes("demo")) return { bg: "rgba(147, 51, 234, 0.12)", color: "#9333ea" };
    if (cat.includes("payment")) return { bg: "rgba(5, 150, 105, 0.12)", color: "#059669" };
    if (cat.includes("urgent")) return { bg: "rgba(220, 38, 38, 0.12)", color: "#dc2626" };
    return { bg: "rgba(100, 116, 139, 0.12)", color: "var(--text3)" };
  };

  // Toast message
  const [toastMessage, setToastMessage] = useState("");

  // In-place Interactive Header Badges
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showPriorityMenu, setShowPriorityMenu] = useState(false);

  // In-place Contact & Timeline Editing
  const [isEditingContact, setIsEditingContact] = useState(false);
  const [contactFormData, setContactFormData] = useState({
    name: "",
    phone: "",
    email: "",
    source: "Website",
    enquiryDate: "",
    followUpDate: "",
    followUpTime: ""
  });
  const [savingContact, setSavingContact] = useState(false);

  // In-place Sales Strategy Editing
  const [isEditingSales, setIsEditingSales] = useState(false);
  const [salesFormData, setSalesFormData] = useState({
    quality: "Warm Lead",
    priority: 3,
    nextAction: "",
    lostReason: ""
  });
  const [savingSales, setSavingSales] = useState(false);

  // In-place Sticky Note Editing
  const [isEditingStickyNote, setIsEditingStickyNote] = useState(false);
  const [stickyNoteText, setStickyNoteText] = useState("");
  const [savingStickyNote, setSavingStickyNote] = useState(false);

  // In-place Courses Editing
  const [isEditingCourses, setIsEditingCourses] = useState(false);
  const [coursesEdit, setCoursesEdit] = useState([]);
  const [discountTypeEdit, setDiscountTypeEdit] = useState("none");
  const [discountValueEdit, setDiscountValueEdit] = useState(0);
  const [paidAmountEdit, setPaidAmountEdit] = useState(0);
  const [remainingDueDateEdit, setRemainingDueDateEdit] = useState("");
  const [paymentNotesEdit, setPaymentNotesEdit] = useState("");
  const [savingCourses, setSavingCourses] = useState(false);

  // Payment Recording Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [isIncrementalPayment, setIsIncrementalPayment] = useState(true);
  const [paymentDueDate, setPaymentDueDate] = useState("");
  const [paymentNoteText, setPaymentNoteText] = useState("");
  const [paymentCourseName, setPaymentCourseName] = useState("");
  const [recordingPayment, setRecordingPayment] = useState(false);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 4000);
  };

  const fetchLead = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await axios.get(`/api/leads/${id}`);
      if (res.data && res.data.success) {
        setLead(res.data.data);
      }
    } catch (err) {
      setError("Lead not found or unable to load details.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLead();
  }, [id]);

  // Helpers
  const formatDateDisplay = (dateVal) => {
    if (!dateVal) return "—";
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  };

  const formatFollowUpDateDisplay = (dateVal) => {
    if (!dateVal) return "—";
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "—";
    const curYear = new Date().getFullYear();
    const targetDate = d.getFullYear() < curYear ? new Date() : d;
    return targetDate.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  };

  const formatDateTimeDisplay = (dateVal) => {
    if (!dateVal) return "—";
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    });
  };

  const formatTime12 = (timeStr) => {
    if (!timeStr) return "";
    // If it's a Date object
    if (timeStr instanceof Date && !isNaN(timeStr.getTime())) {
      let h = timeStr.getHours();
      const m = String(timeStr.getMinutes()).padStart(2, "0");
      const ampm = h >= 12 ? "PM" : "AM";
      h = h % 12 || 12;
      return `${h}:${m} ${ampm}`;
    }

    let clean = String(timeStr).trim();
    if (!clean) return "";

    // If passed an ISO timestamp or date-time string e.g. "2026-11-05T13:30:00.000Z"
    if (clean.includes("T") || (clean.includes("-") && clean.includes(":"))) {
      const parsedDate = new Date(clean);
      if (!isNaN(parsedDate.getTime())) {
        let h = parsedDate.getHours();
        const m = String(parsedDate.getMinutes()).padStart(2, "0");
        const ampm = h >= 12 ? "PM" : "AM";
        h = h % 12 || 12;
        return `${h}:${m} ${ampm}`;
      }
    }

    // Strip accidental repeated suffixes e.g. "PM AM" -> "PM"
    clean = clean.replace(/\b(am|pm)\s*(am|pm)\b/gi, "$1");

    // If already in 12-hour format e.g. "6:30 PM" or "06:30 AM"
    const match12 = clean.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
    if (match12) {
      let h = parseInt(match12[1], 10);
      const m = match12[2];
      const ampm = match12[3].toUpperCase();
      if (h === 0) h = 12;
      else if (h > 12) h = h % 12;
      return `${h}:${m} ${ampm}`;
    }

    // Compact e.g. "630pm", "630 PM"
    const m3 = clean.match(/^(\d{1})(\d{2})\s*(am|pm)?$/i);
    if (m3) {
      let h = parseInt(m3[1], 10);
      const m = m3[2];
      const ampm = (m3[3] || (h <= 6 ? "pm" : "am")).toUpperCase();
      return `${h}:${m} ${ampm}`;
    }

    // Standard 24-hour format "HH:mm" (e.g. "18:30" -> "6:30 PM")
    const parts = clean.split(":");
    if (parts.length >= 2) {
      const hours = parseInt(parts[0], 10);
      if (!isNaN(hours)) {
        const minutes = (parts[1] || "").replace(/[^0-9]/g, "").padStart(2, "0").slice(0, 2) || "00";
        const ampm = hours >= 12 ? "PM" : "AM";
        const formattedHours = hours % 12 === 0 ? 12 : hours % 12;
        return `${formattedHours}:${minutes} ${ampm}`;
      }
    }

    return clean;
  };

  const cleanPhone = (phone) => {
    if (!phone) return "";
    return phone.replace(/[^0-9]/g, "");
  };

  const formatRupees = (amount) => {
    return "₹" + Number(amount || 0).toLocaleString("en-IN");
  };

  const SOURCE_OPTIONS = [
    "Website",
    "Instagram",
    "WhatsApp",
    "Facebook",
    "Google Ads",
    "Reference / Referral",
    "Cold Call",
    "Walk-in",
    "Email Campaign",
    "Other"
  ];

  const formatDuration = (totalSec) => {
    if (!totalSec || totalSec <= 0) return "0s";
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    if (m === 0) return `${s}s`;
    return `${m}m ${s}s`;
  };

  // General quick patch helper
  const handleQuickUpdate = async (patchObj, successMsg = "Lead updated.") => {
    try {
      const res = await axios.patch(`/api/leads/${lead._id}/quick`, patchObj);
      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast(successMsg);
        if (onDataChange) onDataChange();
        return true;
      }
    } catch (err) {
      alert("Failed to update: " + (err.response?.data?.message || err.message));
      return false;
    }
  };

  // Start editing contact
  const startEditingContact = () => {
    setContactFormData({
      name: lead.name || "",
      phone: lead.phone || "",
      email: lead.email || "",
      source: lead.source || "Website",
      enquiryDate: lead.enquiryDate ? new Date(lead.enquiryDate).toISOString().split("T")[0] : "",
      followUpDate: lead.followUpDate ? new Date(lead.followUpDate).toISOString().split("T")[0] : "",
      followUpTime: lead.followUpTime || ""
    });
    setIsEditingContact(true);
  };

  const handleSaveContact = async () => {
    if (!contactFormData.name.trim()) {
      alert("Lead name is required.");
      return;
    }
    try {
      setSavingContact(true);
      const payload = {
        name: contactFormData.name.trim(),
        phone: contactFormData.phone.trim(),
        email: contactFormData.email.trim(),
        source: contactFormData.source,
        enquiryDate: contactFormData.enquiryDate ? new Date(contactFormData.enquiryDate) : null,
        followUpDate: contactFormData.followUpDate ? new Date(contactFormData.followUpDate) : null,
        followUpTime: contactFormData.followUpTime ? contactFormData.followUpTime.trim() : ""
      };
      const ok = await handleQuickUpdate(payload, "✓ Contact & timeline updated");
      if (ok) {
        setIsEditingContact(false);
      }
    } finally {
      setSavingContact(false);
    }
  };

  // Start editing sales strategy
  const startEditingSales = () => {
    setSalesFormData({
      quality: lead.quality || "Warm Lead",
      priority: lead.priority !== undefined ? lead.priority : 3,
      nextAction: lead.nextAction || "",
      lostReason: lead.lostReason || ""
    });
    setIsEditingSales(true);
  };

  const handleSaveSales = async () => {
    try {
      setSavingSales(true);
      const payload = {
        quality: salesFormData.quality,
        priority: Number(salesFormData.priority),
        nextAction: salesFormData.nextAction.trim(),
        lostReason: salesFormData.lostReason.trim()
      };
      const ok = await handleQuickUpdate(payload, "✓ Sales strategy updated");
      if (ok) {
        setIsEditingSales(false);
      }
    } finally {
      setSavingSales(false);
    }
  };

  // Sticky Note Handlers
  const startEditingStickyNote = () => {
    setStickyNoteText(lead.reminderNote || "");
    setIsEditingStickyNote(true);
  };

  const handleSaveStickyNote = async () => {
    try {
      setSavingStickyNote(true);
      const ok = await handleQuickUpdate(
        { reminderNote: stickyNoteText.trim() },
        stickyNoteText.trim() ? "✓ Pinned note updated" : "✓ Pinned note cleared"
      );
      if (ok) {
        setIsEditingStickyNote(false);
      }
    } finally {
      setSavingStickyNote(false);
    }
  };

  const handleClearStickyNote = async () => {
    if (window.confirm("Remove pinned reminder note?")) {
      await handleQuickUpdate({ reminderNote: "" }, "✓ Pinned note removed");
      setIsEditingStickyNote(false);
    }
  };

  // Courses Edit Handlers
  const startEditingCourses = () => {
    setCoursesEdit(lead.enrolledCourses ? JSON.parse(JSON.stringify(lead.enrolledCourses)) : []);
    setDiscountTypeEdit(lead.discountType || "none");
    setDiscountValueEdit(lead.discountValue || 0);
    setPaidAmountEdit(lead.paidAmount || 0);
    setRemainingDueDateEdit(lead.remainingDueDate ? new Date(lead.remainingDueDate).toISOString().split("T")[0] : "");
    setPaymentNotesEdit(lead.paymentNotes || "");
    setIsEditingCourses(true);
  };

  const handleSaveCourses = async () => {
    try {
      setSavingCourses(true);
      const payload = {
        enrolledCourses: coursesEdit,
        discountType: discountTypeEdit,
        discountValue: Number(discountValueEdit || 0),
        paidAmount: Number(paidAmountEdit || 0),
        remainingDueDate: remainingDueDateEdit ? new Date(remainingDueDateEdit) : null,
        paymentNotes: paymentNotesEdit.trim()
      };
      const ok = await handleQuickUpdate(payload, "✓ Enrolled courses, fees & payment details updated");
      if (ok) {
        setIsEditingCourses(false);
      }
    } finally {
      setSavingCourses(false);
    }
  };

  // Payment Recording Modal Handlers
  const handleOpenPaymentModal = () => {
    setPaymentAmount("");
    setIsIncrementalPayment(true);
    setPaymentDueDate(lead.remainingDueDate ? new Date(lead.remainingDueDate).toISOString().split("T")[0] : "");
    setPaymentNoteText(lead.paymentNotes || "");
    setPaymentCourseName(lead.enrolledCourses?.[0]?.courseName || "");
    setShowPaymentModal(true);
  };

  const handleSavePayment = async (e) => {
    e.preventDefault();
    const amtNum = Number(paymentAmount);
    if (isNaN(amtNum) || amtNum < 0) {
      alert("Please enter a valid payment amount.");
      return;
    }
    try {
      setRecordingPayment(true);
      const res = await axios.post(`/api/leads/${lead._id}/record-payment`, {
        amount: amtNum,
        isIncremental: isIncrementalPayment,
        remainingDueDate: paymentDueDate || null,
        paymentNotes: paymentNoteText,
        courseName: paymentCourseName
      });
      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast(res.data.message || "✓ Payment recorded successfully!");
        setShowPaymentModal(false);
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to record payment: " + (err.response?.data?.message || err.message));
    } finally {
      setRecordingPayment(false);
    }
  };

  // Handle 1-Click Claim Colleague Lead & Auto-Open Payment Modal
  const handleClaimLead = async () => {
    if (!lead) return;
    const prevOwner = lead.colleagueName || "Teammate";
    const confirmClaim = window.confirm(
      `Claim "${lead.name}" from colleague (${prevOwner}) and transfer into your personal active pipeline?`
    );
    if (!confirmClaim) return;

    try {
      const res = await axios.post(`/api/leads/${lead._id}/claim-lead`);
      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast(`⚡ Lead claimed! Transferred from ${prevOwner} into your personal pipeline.`);
        if (onDataChange) onDataChange();
        // Automatically open the payment modal so the counselor can record payment/token on the spot!
        setTimeout(() => {
          handleOpenPaymentModal();
        }, 350);
      }
    } catch (err) {
      alert("Failed to claim lead: " + (err.response?.data?.message || err.message));
    }
  };

  // Helper to reliably compute follow-up Date object
  const getLeadFollowUpDateTime = () => {
    if (!lead || !lead.followUpDate) return null;
    let base = new Date(lead.followUpDate);
    if (isNaN(base.getTime())) return null;

    // Safety guard: If date is from a past year (e.g. 2025), roll forward to current date so stale years never display
    const curYear = new Date().getFullYear();
    if (base.getFullYear() < curYear) {
      const today = new Date();
      base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    }

    let h = 0;
    let m = 0;
    if (lead.followUpTime) {
      const timeVal = String(lead.followUpTime).trim();
      if (timeVal.includes("T") && timeVal.includes("Z")) {
        const parsedIso = new Date(timeVal);
        if (!isNaN(parsedIso.getTime())) return parsedIso;
      }
      let clean = timeVal.replace(/\b(am|pm)\s*(am|pm)\b/gi, "$1");
      const match12 = clean.match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
      if (match12) {
        h = parseInt(match12[1], 10) || 0;
        m = parseInt(match12[2], 10) || 0;
        const ampm = (match12[3] || "").toLowerCase();
        if (ampm === "pm" && h < 12) h += 12;
        if (ampm === "am" && h === 12) h = 0;
      } else if (clean.includes(":")) {
        const parts = clean.split(":");
        h = parseInt(parts[0], 10) || 0;
        m = parseInt(parts[1], 10) || 0;
      }
    }
    return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0, 0);
  };

  // Follow-up status calculation (Snooze Guard: Never report overdue if actively snoozed)
  const getFollowUpStatus = () => {
    if (!lead) return null;

    if (lead.followUpDate) {
      const dt = getLeadFollowUpDateTime();
      if (!dt) return null;

      const diffMs = dt.getTime() - now.getTime();
      const diffMinutes = Math.floor(diffMs / (1000 * 60));

      if (diffMs < 0) {
        // If overdue, but on a future cooldown/snooze (e.g. 30d cooldown), do not show overdue!
        if (lead.snoozedUntil && new Date(lead.snoozedUntil).getTime() > now.getTime()) {
          return { type: "snoozed", label: "SNOOZED" };
        }
        return { type: "overdue", label: "OVERDUE" };
      } else if (diffMinutes <= 15) {
        return { type: "duesoon", label: "DUE SOON" };
      } else {
        return { type: "upcoming", label: "UPCOMING" };
      }
    }

    if (lead.snoozedUntil && new Date(lead.snoozedUntil).getTime() > now.getTime()) {
      return { type: "snoozed", label: "SNOOZED" };
    }

    return null;
  };

  // Live Time Remaining / Countdown Formatter for Follow-up or Snooze
  const getFollowUpTimeRemaining = () => {
    if (!lead) return null;

    if (lead.followUpDate) {
      const dt = getLeadFollowUpDateTime();
      if (!dt) return null;

      const diffMs = dt.getTime() - now.getTime();

      if (diffMs < 0) {
        // If past follow-up date, check if actively on cooldown snooze
        if (lead.snoozedUntil && new Date(lead.snoozedUntil).getTime() > now.getTime()) {
          const snoozeDt = new Date(lead.snoozedUntil);
          const diffSnoozeMs = snoozeDt.getTime() - now.getTime();
          const days = Math.max(1, Math.ceil(diffSnoozeMs / (1000 * 60 * 60 * 24)));
          return {
            type: "snoozed",
            text: `Snoozed (${days}d left)`,
            icon: "💤",
            bg: "rgba(100, 116, 139, 0.15)",
            color: "#94a3b8",
            border: "rgba(100, 116, 139, 0.35)"
          };
        }

        const totalMins = Math.floor(-diffMs / (1000 * 60));
        if (totalMins < 60) {
          return {
            type: "overdue",
            text: `Overdue by ${totalMins}m`,
            icon: "⚠️",
            bg: "rgba(239, 68, 68, 0.15)",
            color: "#ef4444",
            border: "rgba(239, 68, 68, 0.35)"
          };
        }
        const hours = Math.floor(totalMins / 60);
        const remMins = totalMins % 60;
        if (hours < 24) {
          return {
            type: "overdue",
            text: `Overdue by ${hours}h ${remMins > 0 ? `${remMins}m` : ""}`.trim(),
            icon: "⚠️",
            bg: "rgba(239, 68, 68, 0.15)",
            color: "#ef4444",
            border: "rgba(239, 68, 68, 0.35)"
          };
        }
        const days = Math.floor(hours / 24);
        const remHours = hours % 24;
        return {
          type: "overdue",
          text: `Overdue by ${days}d ${remHours > 0 ? `${remHours}h` : ""}`.trim(),
          icon: "⚠️",
          bg: "rgba(239, 68, 68, 0.15)",
          color: "#ef4444",
          border: "rgba(239, 68, 68, 0.35)"
        };
      } else {
        const diffMinutes = Math.floor(diffMs / (1000 * 60));
        if (diffMinutes === 0) {
          return {
            type: "duenow",
            text: "Due now",
            icon: "⚡",
            bg: "rgba(245, 158, 11, 0.15)",
            color: "#f59e0b",
            border: "rgba(245, 158, 11, 0.35)"
          };
        }
        if (diffMinutes < 60) {
          return {
            type: "duesoon",
            text: `In ${diffMinutes}m`,
            icon: "⏱️",
            bg: "rgba(16, 185, 129, 0.15)",
            color: "#10b981",
            border: "rgba(16, 185, 129, 0.35)"
          };
        }
        const hours = Math.floor(diffMinutes / 60);
        const remMins = diffMinutes % 60;
        if (hours < 24) {
          return {
            type: "upcoming",
            text: `In ${hours}h ${remMins > 0 ? `${remMins}m` : ""}`.trim(),
            icon: "⏳",
            bg: "rgba(59, 130, 246, 0.15)",
            color: "#3b82f6",
            border: "rgba(59, 130, 246, 0.35)"
          };
        }
        const days = Math.floor(hours / 24);
        const remHours = hours % 24;
        return {
          type: "future",
          text: `In ${days}d ${remHours > 0 ? `${remHours}h` : ""}`.trim(),
          icon: "📅",
          bg: "rgba(99, 102, 241, 0.15)",
          color: "#818cf8",
          border: "rgba(99, 102, 241, 0.35)"
        };
      }
    }

    if (lead.snoozedUntil && new Date(lead.snoozedUntil).getTime() > now.getTime()) {
      const snoozeDt = new Date(lead.snoozedUntil);
      const diffMs = snoozeDt.getTime() - now.getTime();
      const days = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      return {
        type: "snoozed",
        text: `Snoozed (${days}d left)`,
        icon: "💤",
        bg: "rgba(100, 116, 139, 0.15)",
        color: "#94a3b8",
        border: "rgba(100, 116, 139, 0.35)"
      };
    }

    return null;
  };

  const handleUnsnooze = async () => {
    if (!lead) return;
    try {
      const res = await axios.post(`/api/leads/${lead._id}/snooze`, { unsnooze: true });
      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast("✓ Lead unsnoozed and returned to calling queue");
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to unsnooze: " + (err.response?.data?.message || err.message));
    }
  };

  // One-tap Stage Update via PATCH /api/leads/:id/quick
  const handleStageChange = async (newStage) => {
    if (!lead || lead.stage === newStage) return;
    try {
      const res = await axios.patch(`/api/leads/${lead._id}/quick`, {
        stage: newStage
      });
      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast(`Stage updated to ${newStage}`);
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to update stage: " + (err.response?.data?.message || err.message));
    }
  };

  // Call click handler: triggers silent Ozonetel call + displays side widget & logs call
  const handleCallClick = async () => {
    if (!lead || !lead.phone) {
      alert("No phone number available for this lead.");
      return;
    }

    try {
      const updated = await initiateCall(lead, (updatedLead) => {
        setLead(updatedLead);
        if (onDataChange) onDataChange();
      });

      if (updated && updated.callCount) {
        showToast(`📞 Dialing ${lead.name} via Ozonetel... (Call #${updated.callCount})`);
      } else {
        showToast(`📞 Dialing ${lead.name} via Ozonetel...`);
      }
    } catch (err) {
      console.error("Failed to initiate call:", err);
      showToast(`📞 Calling ${lead.name} via Ozonetel...`);
    }
  };

  // Quick Reschedule Save
  const handleSaveReschedule = async () => {
    if (!lead) return;
    try {
      setSavingReschedule(true);
      const res = await axios.patch(`/api/leads/${lead._id}/quick`, {
        followUpDate: rescheduleDate ? new Date(rescheduleDate) : null,
        followUpTime: rescheduleTime ? rescheduleTime.trim() : ""
      });

      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast("Follow-up rescheduled.");
        setShowRescheduleModal(false);
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to reschedule: " + (err.response?.data?.message || err.message));
    } finally {
      setSavingReschedule(false);
    }
  };

  // 1-Click Mark Done in LeadDetail
  const handleMarkDone = async () => {
    if (!lead) return;
    try {
      const res = await axios.patch(`/api/leads/${lead._id}/quick`, { markDone: true });
      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast("✓ Follow-up marked as completed!");
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to complete follow-up: " + (err.response?.data?.message || err.message));
    }
  };

  // 1-Click Clear Follow-up in LeadDetail
  const handleClearFollowUp = async () => {
    if (!lead) return;
    try {
      const res = await axios.post(`/api/leads/${lead._id}/clear-followup`);
      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast("✕ Follow-up schedule cleared.");
        setShowRescheduleModal(false);
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to clear follow-up: " + (err.response?.data?.message || err.message));
    }
  };

  // ADD INTERACTION: Uses POST /api/leads/:id/comments ($push)
  const handleVoicemailToggle = async () => {
    if (!lead) return;
    const nextStatus = !Boolean(lead.isVoicemailPool);
    try {
      const res = await axios.post(`/api/leads/${lead._id}/voicemail-toggle`, {
        status: nextStatus
      });
      if (res.data && res.data.success) {
        setLead(res.data.data);
        const inPool = Boolean(res.data.data?.isVoicemailPool ?? res.data.isVoicemailPool ?? nextStatus);
        showToast(inPool ? "✓ Added to Voicemail Hub" : "✓ Removed from Voicemail Hub");
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to toggle voicemail pool: " + (err.response?.data?.message || err.message));
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim()) return;

    try {
      setAddingComment(true);
      const res = await axios.post(`/api/leads/${lead._id}/comments`, {
        text: commentText.trim(),
        outcome: selectedOutcome
      });

      if (res.data && res.data.success) {
        const trimmedComment = commentText.trim();
        if (syncCommentToOfficial && lead.leadId) {
          await syncToOfficialCrm(lead.leadId, {
            description: trimmedComment
          });
        }
        setLead(res.data.data);
        setCommentText("");
        showToast(
          syncCommentToOfficial && lead.leadId
            ? "Interaction added & synced to Official CRM!"
            : "Interaction added to permanent history."
        );
        setShowFollowUpPrompt(true); // Offer immediate next follow-up scheduling
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to add interaction: " + (err.response?.data?.message || err.message));
    } finally {
      setAddingComment(false);
    }
  };

  // POST-CALL QUICK SCHEDULER: Set next follow-up right after interaction
  const handlePostCallSchedule = async () => {
    try {
      setScheduling(true);
      const updateData = {
        followUpDate: schedDate ? new Date(schedDate) : null,
        followUpTime: schedTime ? schedTime.trim() : ""
      };

      const res = await axios.patch(`/api/leads/${lead._id}/quick`, updateData);
      if (res.data && res.data.success) {
        setLead(res.data.data);
        showToast("Next follow-up scheduled.");
        setShowFollowUpPrompt(false);
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to schedule: " + (err.response?.data?.message || err.message));
    } finally {
      setScheduling(false);
    }
  };

  // INLINE COMMENT EDIT: PATCH /api/leads/:id/comments/:commentId
  const handleSaveCommentEdit = async (commentId) => {
    if (!editCommentText.trim()) return;
    try {
      setSavingCommentEdit(true);
      const res = await axios.patch(`/api/leads/${lead._id}/comments/${commentId}`, {
        text: editCommentText.trim(),
        outcome: editCommentOutcome
      });

      if (res.data && res.data.success) {
        setLead(res.data.data);
        setEditingCommentId(null);
        showToast("Interaction updated.");
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to update comment: " + (err.response?.data?.message || err.message));
    } finally {
      setSavingCommentEdit(false);
    }
  };

  // DELETE COMMENT: DELETE /api/leads/:id/comments/:commentId
  const handleDeleteCommentConfirm = async () => {
    if (!commentToDelete) return;
    try {
      setDeletingComment(true);
      const res = await axios.delete(
        `/api/leads/${lead._id}/comments/${commentToDelete.commentId}`
      );

      if (res.data && res.data.success) {
        setLead(res.data.data);
        setCommentToDelete(null);
        showToast("Interaction deleted.");
        if (onDataChange) onDataChange();
      }
    } catch (err) {
      alert("Failed to delete comment: " + (err.response?.data?.message || err.message));
    } finally {
      setDeletingComment(false);
    }
  };

  // DELETE LEAD: DELETE /api/leads/:id
  const handleDeleteLeadConfirm = async () => {
    try {
      setDeletingLead(true);
      const res = await axios.delete(`/api/leads/${lead._id}`);
      if (res.data && res.data.success) {
        if (onDataChange) onDataChange();
        navigate("/");
      }
    } catch (err) {
      alert("Failed to delete lead: " + (err.response?.data?.message || err.message));
      setDeletingLead(false);
    }
  };

  if (loading) {
    return (
      <div className="page" style={{ textAlign: "center", padding: "4rem" }}>
        Loading lead details...
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="page" style={{ textAlign: "center", padding: "4rem" }}>
        <h2 style={{ color: "var(--danger)", marginBottom: "1rem" }}>⚠️ Lead Not Found</h2>
        <p style={{ color: "var(--text2)", marginBottom: "1.5rem" }}>
          The requested lead does not exist or has been removed.
        </p>
        <Link to="/" className="btn btn-primary">
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const pipelineStages = ["New", "Contacted", "Interested", "Negotiation", "Converted", "Lost"];
  const outcomeOptions = [
    "Connected — Interested",
    "Connected — Call Back",
    "Not Connected",
    "Switched Off",
    "Voicemail",
    "Rescheduled",
    "Not Interested"
  ];

  const followUpStatus = getFollowUpStatus();
  const followUpTimeRemaining = getFollowUpTimeRemaining();
  const cleaned = cleanPhone(lead.phone);

  // Portal Lead ID and Check URLs for Henry Harvin CRM integration
  const portalLeadId = String(lead.leadId || "").trim().replace(/^LD-?/i, "") || lead._id;
  const leadCheckUrl = `https://crm.henryharvin.com/portal-new/get_lead_contact_details?id=${portalLeadId}`;
  const callCheckUrl = `https://crm.henryharvin.com/portal-new/call/report/view?id=${portalLeadId}`;

  // Comments sorted newest first
  const sortedComments = [...(lead.comments || [])].sort((a, b) => {
    return new Date(b.addedAt) - new Date(a.addedAt);
  });

  const isTodayDate = (dateVal) => {
    if (!dateVal) return false;
    const d = new Date(dateVal);
    const today = new Date();
    return (
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear()
    );
  };

  return (
    <div className="page">
      {/* Toast */}
      {toastMessage && (
        <div
          style={{
            position: "fixed",
            bottom: "1.5rem",
            right: "1.5rem",
            background: "#059669",
            color: "#ffffff",
            padding: "0.75rem 1.25rem",
            borderRadius: "var(--radius)",
            boxShadow: "var(--shadow-lg)",
            fontWeight: 600,
            zIndex: 1200
          }}
        >
          ✓ {toastMessage}
        </div>
      )}

      {/* Top Breadcrumb Navigation */}
      <div style={{ marginBottom: "1rem" }}>
        <Link
          to="/"
          style={{
            fontSize: "0.88rem",
            color: "var(--accent)",
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem"
          }}
        >
          ← Back to Calling Queue & Dashboard
        </Link>
      </div>

      {/* HEADER SECTION */}
      <div
        className="card-padded"
        style={{
          marginBottom: "1.5rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem"
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "var(--text)" }}>
              {lead.name}
            </h1>
            <span
              style={{
                fontSize: "0.85rem",
                fontWeight: 700,
                background: "var(--surface2)",
                padding: "0.2rem 0.6rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border)"
              }}
            >
              {lead.leadId}
            </span>
            <a
              href={leadCheckUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: "0.74rem",
                fontWeight: 700,
                color: "var(--accent)",
                background: "var(--accent-bg)",
                border: "1px solid rgba(99, 102, 241, 0.35)",
                padding: "0.15rem 0.5rem",
                borderRadius: "6px",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.25rem"
              }}
              title={`Open Lead Check in Henry Harvin Portal (ID: ${portalLeadId})`}
            >
              <span>📋 Lead Check ↗</span>
            </a>
            <a
              href={callCheckUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: "0.74rem",
                fontWeight: 700,
                color: "#0284c7",
                background: "rgba(14, 165, 233, 0.08)",
                border: "1px solid rgba(14, 165, 233, 0.35)",
                padding: "0.15rem 0.5rem",
                borderRadius: "6px",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.25rem"
              }}
              title={`Open Call Check in Henry Harvin Portal (ID: ${portalLeadId})`}
            >
              <span>📞 Call Check ↗</span>
            </a>
            {/* 1-Click Interactive Quality Badge */}
            <div style={{ position: "relative", display: "inline-block" }}>
              <button
                type="button"
                onClick={() => setShowQualityMenu((prev) => !prev)}
                className={`badge badge-${lead.quality === "Hot Lead" ? "hot" : lead.quality === "Cold Lead" ? "cold" : "warm"}`}
                style={{
                  fontSize: "0.75rem",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  border: "none",
                  padding: "0.2rem 0.55rem"
                }}
                title="Click to quickly switch lead quality"
              >
                <span>{lead.quality}</span>
                <span style={{ fontSize: "0.65rem", opacity: 0.8 }}>▾</span>
              </button>

              {showQualityMenu && (
                <>
                  <div
                    style={{ position: "fixed", inset: 0, zIndex: 105 }}
                    onClick={() => setShowQualityMenu(false)}
                  />
                  <div
                    style={{
                      position: "absolute",
                      top: "calc(100% + 4px)",
                      left: 0,
                      zIndex: 110,
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.25)",
                      padding: "0.35rem",
                      minWidth: "145px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.2rem"
                    }}
                  >
                    {[
                      { val: "Hot Lead", icon: "🔥", desc: "Ready to enroll" },
                      { val: "Warm Lead", icon: "⚡", desc: "Engaged & inquiring" },
                      { val: "Cold Lead", icon: "❄️", desc: "Low response" }
                    ].map((q) => (
                      <button
                        key={q.val}
                        type="button"
                        onClick={() => {
                          setShowQualityMenu(false);
                          handleQuickUpdate({ quality: q.val }, `Quality updated to ${q.val}`);
                        }}
                        style={{
                          textAlign: "left",
                          padding: "0.4rem 0.6rem",
                          borderRadius: "5px",
                          border: "none",
                          background: lead.quality === q.val ? "var(--surface2)" : "transparent",
                          fontWeight: lead.quality === q.val ? 700 : 500,
                          fontSize: "0.8rem",
                          color: "var(--text)",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "0.4rem"
                        }}
                      >
                        <span>{q.icon}</span>
                        <span>{q.val}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* 1-Click Interactive Priority Badge */}
            <div style={{ position: "relative", display: "inline-block" }}>
              <button
                type="button"
                onClick={() => setShowPriorityMenu((prev) => !prev)}
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  padding: "0.2rem 0.55rem",
                  borderRadius: "9999px",
                  background:
                    lead.priority === 1
                      ? "#dc2626"
                      : lead.priority === 2
                      ? "#ea580c"
                      : lead.priority === 3
                      ? "#f59e0b"
                      : lead.priority === 4
                      ? "#3b82f6"
                      : "#64748b",
                  color: "#ffffff",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  border: "none"
                }}
                title="Click to quickly switch priority level"
              >
                <span>P{lead.priority}</span>
                <span style={{ fontSize: "0.65rem", opacity: 0.8 }}>▾</span>
              </button>

              {showPriorityMenu && (
                <>
                  <div
                    style={{ position: "fixed", inset: 0, zIndex: 105 }}
                    onClick={() => setShowPriorityMenu(false)}
                  />
                  <div
                    style={{
                      position: "absolute",
                      top: "calc(100% + 4px)",
                      left: 0,
                      zIndex: 110,
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.25)",
                      padding: "0.35rem",
                      minWidth: "155px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.2rem"
                    }}
                  >
                    {[
                      { val: 1, label: "P1 (Urgent)", color: "#dc2626" },
                      { val: 2, label: "P2 (High)", color: "#ea580c" },
                      { val: 3, label: "P3 (Normal)", color: "#f59e0b" },
                      { val: 4, label: "P4 (Low)", color: "#3b82f6" },
                      { val: 5, label: "P5 (Lowest)", color: "#64748b" }
                    ].map((p) => (
                      <button
                        key={p.val}
                        type="button"
                        onClick={() => {
                          setShowPriorityMenu(false);
                          handleQuickUpdate({ priority: p.val }, `Priority set to P${p.val}`);
                        }}
                        style={{
                          textAlign: "left",
                          padding: "0.4rem 0.6rem",
                          borderRadius: "5px",
                          border: "none",
                          background: lead.priority === p.val ? "var(--surface2)" : "transparent",
                          fontWeight: lead.priority === p.val ? 700 : 500,
                          fontSize: "0.8rem",
                          color: "var(--text)",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "0.4rem"
                        }}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            background: p.color,
                            display: "inline-block"
                          }}
                        />
                        <span>{p.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <span style={{ fontSize: "0.85rem", color: "var(--text3)" }}>
              via {lead.source}
            </span>
            {lead.leadScope === "colleague_lead" && (
              <span
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  padding: "0.2rem 0.55rem",
                  borderRadius: "9999px",
                  background: "rgba(168, 85, 247, 0.15)",
                  color: "#9333ea",
                  border: "1px solid #d8b4fe",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.3rem"
                }}
                title={`Colleague Lead (Assigned: ${lead.colleagueName || "Teammate"})`}
              >
                👥 Colleague: {lead.colleagueName || "Teammate"}
              </span>
            )}
            {lead.claimedAt && (
              <span
                style={{
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  padding: "0.18rem 0.5rem",
                  borderRadius: "9999px",
                  background: "rgba(16, 185, 129, 0.15)",
                  color: "#059669",
                  border: "1px solid #6ee7b7"
                }}
                title={`Claimed into your personal pipeline on ${formatDateDisplay(lead.claimedAt)}`}
              >
                ⚡ Claimed
              </span>
            )}
            {lead.isVoicemailPool && (
              <span
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  padding: "0.2rem 0.5rem",
                  borderRadius: "9999px",
                  background: "#7c3aed",
                  color: "#ffffff"
                }}
              >
                🎙️ Voicemail Pool
              </span>
            )}
            {lead.snoozedUntil && new Date(lead.snoozedUntil) > new Date() && !lead.followUpDate && (
              <span
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  padding: "0.2rem 0.5rem",
                  borderRadius: "9999px",
                  background: "#64748b",
                  color: "#ffffff"
                }}
                title={lead.snoozeReason ? `Snoozed: ${lead.snoozeReason}` : "Snoozed"}
              >
                💤 Snoozed ({Math.max(1, Math.ceil((new Date(lead.snoozedUntil) - new Date()) / (1000 * 60 * 60 * 24)))}d left)
              </span>
            )}
            {lead.paidAmount > 0 && (
              <span
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  padding: "0.2rem 0.55rem",
                  borderRadius: "9999px",
                  background:
                    lead.paymentStatus === "Fully Paid"
                      ? "rgba(16, 185, 129, 0.15)"
                      : "rgba(245, 158, 11, 0.15)",
                  color:
                    lead.paymentStatus === "Fully Paid"
                      ? "#059669"
                      : "#d97706",
                  border: `1px solid ${
                    lead.paymentStatus === "Fully Paid" ? "#6ee7b7" : "#fcd34d"
                  }`
                }}
                title={lead.paymentNotes || undefined}
              >
                {lead.paymentStatus === "Fully Paid"
                  ? `🟢 Fully Paid: ${formatRupees(lead.paidAmount)}`
                  : `🟡 Token Paid: ${formatRupees(lead.paidAmount)} • Due: ${formatRupees(lead.balanceAmount)}`}
              </span>
            )}
          </div>

          <div style={{ fontSize: "0.88rem", color: "var(--text2)", marginTop: "0.35rem" }}>
            📞 {lead.phone || "No phone"} • ✉️ {lead.email || "No email"}
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          {lead.leadScope === "colleague_lead" && (
            <button
              type="button"
              onClick={handleClaimLead}
              className="btn"
              style={{
                background: "linear-gradient(135deg, #9333ea 0%, #7c3aed 100%)",
                color: "#ffffff",
                border: "none",
                fontWeight: 800,
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                boxShadow: "0 4px 14px rgba(124, 58, 237, 0.4)"
              }}
              title="Claim this lead from colleague and transfer into your active pipeline"
            >
              ⚡ Claim Lead & Transfer to My Pipeline
            </button>
          )}
          <button
            type="button"
            onClick={handleCallClick}
            className="btn btn-primary"
            title="Trigger Ozonetel Click-to-Call (requires Henry Harvin portal logged in)"
          >
            📞 Call via Ozonetel ({lead.callCount || 0})
          </button>

          {/* Henry Harvin Portal Integration Buttons: Lead Check & Call Check */}
          <a
            href={leadCheckUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-outline"
            style={{
              borderColor: "rgba(99, 102, 241, 0.45)",
              color: "var(--accent)",
              background: "var(--accent-bg)",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem"
            }}
            title={`Open Lead Contact Details on Henry Harvin Portal (ID: ${portalLeadId})`}
          >
            <span>📋 Lead Check</span>
          </a>

          <a
            href={callCheckUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-outline"
            style={{
              borderColor: "rgba(14, 165, 233, 0.45)",
              color: "#0284c7",
              background: "rgba(14, 165, 233, 0.08)",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem"
            }}
            title={`Open Call Report on Henry Harvin Portal (ID: ${portalLeadId})`}
          >
            <span>📞 Call Check</span>
          </a>

          {lead.phone && (
            <a
              href={`tel:${lead.phone}`}
              className="btn btn-outline"
              title="Direct dial from mobile phone"
            >
              📱 Direct Dial
            </a>
          )}

          {/* Email Templates Button */}
          <button
            type="button"
            className="btn"
            style={{
              background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
              color: "#ffffff",
              border: "none",
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem"
            }}
            onClick={() => navigate(`/emails?leadId=${lead._id}`)}
            title="Open Email Hub to compose via official Henry Harvin Outlook (subham.saha@henryharvin.in)"
          >
            <span>📧 Email</span>
          </button>

          {lead.phone && (
            <div style={{ display: "inline-flex", position: "relative" }}>
              <button
                type="button"
                onClick={handleOpenAiWhatsApp}
                className="btn btn-success"
                style={{
                  borderTopRightRadius: 0,
                  borderBottomRightRadius: 0
                }}
                title="AI-crafted personalized WhatsApp message based on all comments & history"
              >
                ✨ WhatsApp AI
              </button>
              <button
                type="button"
                className="btn btn-success"
                style={{
                  padding: "0 0.55rem",
                  borderLeft: "1px solid rgba(255, 255, 255, 0.35)",
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0
                }}
                onClick={() => setShowWaMenu((prev) => !prev)}
                title="Select WhatsApp message template"
              >
                ▾
              </button>

              {showWaMenu && (
                <div
                  ref={waMenuRef}
                  className="wa-quick-dropdown"
                >
                  {/* Sticky Header with Title, Shortcuts, Search & Category Filters */}
                  <div className="wa-dropdown-header">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center"
                      }}
                    >
                      <span
                        style={{
                          fontSize: "0.72rem",
                          fontWeight: 800,
                          color: "var(--text3)",
                          textTransform: "uppercase",
                          letterSpacing: "0.05em"
                        }}
                      >
                        Send Pre-Typed Message ({filteredWaTemplates.length})
                      </span>
                      <div style={{ display: "flex", gap: "0.5rem" }}>
                        <button
                          type="button"
                          onClick={() => {
                            setShowWaMenu(false);
                            navigate(`/whatsapp?leadId=${lead._id}`);
                          }}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#16a34a",
                            cursor: "pointer",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            padding: 0,
                            textDecoration: "underline"
                          }}
                        >
                          Full Hub ↗
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowWaMenu(false);
                            openWhatsAppBar(lead);
                          }}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#64748b",
                            cursor: "pointer",
                            fontSize: "0.72rem",
                            fontWeight: 600,
                            padding: 0,
                            textDecoration: "underline"
                          }}
                        >
                          Bar ↗
                        </button>
                      </div>
                    </div>

                    {/* Instant Search Bar */}
                    <div className="wa-dropdown-search-box">
                      <span className="wa-search-icon-inside">🔍</span>
                      <input
                        ref={waSearchInputRef}
                        type="text"
                        placeholder="Search message, topic or fee..."
                        value={waSearchTerm}
                        onChange={(e) => setWaSearchTerm(e.target.value)}
                        className="wa-dropdown-search-input"
                      />
                      {waSearchTerm && (
                        <button
                          type="button"
                          onClick={() => setWaSearchTerm("")}
                          className="wa-search-clear-btn"
                          title="Clear search"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Category Filter Pills */}
                    <div className="wa-pills-scroll-row">
                      {availableWaCategories.map((cat) => {
                        const isActive = waSelectedCategory === cat;
                        const count =
                          cat === "All"
                            ? (templates || []).length
                            : (templates || []).filter(
                                (t) =>
                                  (t.category || "General").toLowerCase() ===
                                  cat.toLowerCase()
                              ).length;

                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setWaSelectedCategory(cat)}
                            className={`wa-filter-pill-btn ${isActive ? "active" : ""}`}
                          >
                            <span>{cat}</span>
                            <span style={{ opacity: 0.85, fontSize: "0.68rem" }}>
                              ({count})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Scrollable Templates List */}
                  <div className="wa-templates-scroll-list">
                    {filteredWaTemplates.length === 0 ? (
                      <div
                        style={{
                          padding: "1.75rem 1rem",
                          textAlign: "center",
                          color: "var(--text3)"
                        }}
                      >
                        <div style={{ fontSize: "1.5rem", marginBottom: "0.35rem" }}>
                          🔍
                        </div>
                        <div
                          style={{
                            fontSize: "0.86rem",
                            fontWeight: 700,
                            color: "var(--text)",
                            marginBottom: "0.25rem"
                          }}
                        >
                          No message templates found
                        </div>
                        <p
                          style={{
                            fontSize: "0.78rem",
                            margin: "0 0 0.75rem 0",
                            color: "var(--text3)"
                          }}
                        >
                          {waSearchTerm
                            ? `No templates match "${waSearchTerm}" in ${waSelectedCategory}`
                            : `No templates found in ${waSelectedCategory}`}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setWaSearchTerm("");
                            setWaSelectedCategory("All");
                          }}
                          className="btn btn-outline btn-sm"
                          style={{ fontSize: "0.75rem", padding: "0.25rem 0.65rem" }}
                        >
                          ✕ Reset Filters
                        </button>
                      </div>
                    ) : (
                      filteredWaTemplates.map((t) => {
                        const rendered = renderWhatsAppTemplate(t.message, lead);
                        const badgeStyle = getWaCategoryBadgeStyle(t.category);

                        return (
                          <a
                            key={t._id}
                            href={getWhatsAppUrl(lead.phone, rendered)}
                            target={WHATSAPP_TAB_NAME}
                            className="wa-template-row-item"
                            onClick={(e) => {
                              setShowWaMenu(false);
                              openWhatsAppChat(lead.phone, rendered, e);
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: "0.5rem"
                              }}
                            >
                              <strong
                                style={{
                                  fontSize: "0.85rem",
                                  color: "var(--text)"
                                }}
                              >
                                {t.title}
                              </strong>
                              <span
                                style={{
                                  fontSize: "0.68rem",
                                  background: badgeStyle.bg,
                                  color: badgeStyle.color,
                                  padding: "0.1rem 0.45rem",
                                  borderRadius: "10px",
                                  fontWeight: 700,
                                  whiteSpace: "nowrap"
                                }}
                              >
                                {t.category || "General"}
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--text3)",
                                marginTop: "3px",
                                lineHeight: 1.35,
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden"
                              }}
                            >
                              "{rendered}"
                            </div>
                          </a>
                        );
                      })
                    )}

                    {/* Blank chat link */}
                    <a
                      href={getWhatsAppUrl(lead.phone, "")}
                      target={WHATSAPP_TAB_NAME}
                      style={{
                        display: "block",
                        padding: "0.5rem 0.85rem",
                        color: "var(--text2)",
                        textDecoration: "none",
                        fontSize: "0.82rem",
                        borderTop: "1px solid var(--border)",
                        background: "var(--surface)",
                        transition: "background 0.15s ease"
                      }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.background = "var(--surface2)")
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.background = "var(--surface)")
                      }
                      onClick={(e) => {
                        setShowWaMenu(false);
                        openWhatsAppChat(lead.phone, "", e);
                      }}
                    >
                      💬 <strong>Blank Chat</strong> (Empty message bar)
                    </a>
                  </div>

                  {/* Sticky Footer with Hub & Drawer shortcuts */}
                  <div
                    style={{
                      borderTop: "1px solid var(--border)",
                      padding: "0.45rem 0.85rem",
                      background: "var(--surface2)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.35rem",
                      flexShrink: 0
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowWaMenu(false);
                        navigate(`/whatsapp?leadId=${lead._id}`);
                      }}
                      style={{
                        width: "100%",
                        background: "#16a34a",
                        color: "#ffffff",
                        border: "none",
                        borderRadius: "6px",
                        padding: "0.45rem",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.35rem"
                      }}
                    >
                      <span>🚀</span> Open Full WhatsApp Hub & Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowWaMenu(false);
                        openWhatsAppBar(lead);
                      }}
                      style={{
                        width: "100%",
                        background: "rgba(37, 211, 102, 0.08)",
                        color: "#15803d",
                        border: "1px dashed #25D366",
                        borderRadius: "6px",
                        padding: "0.35rem",
                        fontSize: "0.74rem",
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.35rem"
                      }}
                    >
                      <span>💬</span> Quick Messages Drawer
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              startEditingContact();
              startEditingSales();
              const el = document.getElementById("lead-details-section");
              if (el) el.scrollIntoView({ behavior: "smooth" });
            }}
            className="btn btn-outline"
            style={{ fontWeight: 600 }}
            title="Edit contact, timeline, and strategy directly on this screen"
          >
            ⚡ Quick Edit
          </button>
          <Link to={`/edit/${lead._id}`} className="btn btn-secondary">
            ✏️ Full Edit Form
          </Link>
          {lead.leadId && (
            <button
              type="button"
              onClick={openOfficialSyncModal}
              className="btn"
              style={{
                background: "rgba(56, 189, 248, 0.14)",
                color: "#38bdf8",
                border: "1px solid rgba(56, 189, 248, 0.4)",
                fontWeight: 700
              }}
              title="Manually edit and sync any of the 13 Official Henry Harvin CRM fields"
            >
              🔄 Official CRM
            </button>
          )}
          <button
            type="button"
            onClick={handleVoicemailToggle}
            className="btn"
            style={{
              background: lead.isVoicemailPool ? "rgba(168, 85, 247, 0.15)" : "var(--surface2)",
              color: lead.isVoicemailPool ? "#9333ea" : "var(--text)",
              border: `1px solid ${lead.isVoicemailPool ? "#c084fc" : "var(--border)"}`,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem"
            }}
            title="Add or remove lead from Voicemail Pool for daily talk-time building"
          >
            🎙️ {lead.isVoicemailPool ? "In Voicemail Pool ✓" : "+ Voicemail Pool"}
          </button>
          {lead.isVoicemailPool && (
            <Link
              to="/voicemail"
              className="btn btn-outline"
              style={{
                borderColor: "#a855f7",
                color: "#9333ea",
                fontWeight: 600,
                fontSize: "0.85rem"
              }}
              title="Open Voicemail Hub"
            >
              🎙️ Open Voicemail Hub →
            </Link>
          )}

          <button
            type="button"
            className="btn btn-outline"
            style={{ color: "var(--danger)", borderColor: "var(--danger)" }}
            onClick={() => setShowDeleteLeadModal(true)}
          >
            🗑 Delete
          </button>
        </div>
      </div>

      {/* PIPELINE STEPPER */}
      <div style={{ marginBottom: "1.5rem" }}>
        <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--text2)", marginBottom: "0.4rem" }}>
          PIPELINE PROGRESS (Click stage to advance)
        </div>
        <div className="pipeline-stepper">
          {pipelineStages.map((stg, idx) => {
            const isActive = lead.stage === stg;
            return (
              <React.Fragment key={stg}>
                <div
                  className={`pipeline-step ${isActive ? "active" : ""}`}
                  onClick={() => handleStageChange(stg)}
                  title={`Click to mark as ${stg}`}
                >
                  <span>{stg}</span>
                </div>
                {idx < pipelineStages.length - 1 && (
                  <span className="pipeline-arrow">→</span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* AI SMART LEAD UPDATER */}
      <AiLeadUpdater
        lead={lead}
        onLeadUpdated={(updatedLead) => {
          setLead(updatedLead);
          if (onDataChange) onDataChange();
        }}
        showToast={showToast}
      />

      {/* NEXT FOLLOW-UP BANNER */}
      <div
        className="card"
        style={{
          padding: "1rem 1.25rem",
          marginBottom: "1.5rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
          background: "var(--surface2)",
          borderLeft:
            followUpStatus?.type === "overdue"
              ? "5px solid var(--danger)"
              : followUpStatus?.type === "duesoon"
              ? "5px solid var(--warn)"
              : followUpStatus?.type === "snoozed"
              ? "5px solid #64748b"
              : "5px solid var(--success)"
        }}
      >
        <div>
          <div
            style={{
              fontSize: "0.72rem",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              color: "var(--text3)"
            }}
          >
            NEXT FOLLOW-UP APPOINTMENT
          </div>

          {lead.followUpDate ? (
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.2rem", flexWrap: "wrap" }}>
              <span style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--text)" }}>
                {formatFollowUpDateDisplay(lead.followUpDate)} at {formatTime12(lead.followUpTime) || "Anytime"}
              </span>
              {followUpStatus && (
                <span
                  className={
                    followUpStatus.type === "overdue"
                      ? "status-overdue"
                      : followUpStatus.type === "duesoon"
                      ? "status-duesoon"
                      : followUpStatus.type === "snoozed"
                      ? "status-snoozed"
                      : "status-upcoming"
                  }
                >
                  {followUpStatus.label}
                </span>
              )}
              {followUpTimeRemaining && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "0.22rem 0.7rem",
                    borderRadius: "9999px",
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    background: followUpTimeRemaining.bg,
                    color: followUpTimeRemaining.color,
                    border: `1px solid ${followUpTimeRemaining.border}`,
                    letterSpacing: "0.02em"
                  }}
                  title="Time until scheduled follow-up"
                >
                  <span>{followUpTimeRemaining.icon}</span>
                  <span>{followUpTimeRemaining.text}</span>
                </span>
              )}
            </div>
          ) : lead.snoozedUntil && new Date(lead.snoozedUntil) > new Date() ? (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.2rem", flexWrap: "wrap" }}>
                <span style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--text)" }}>
                  💤 Snoozed until {formatDateDisplay(lead.snoozedUntil)} at {formatTime12(lead.snoozedUntil) || "12:00 PM"}
                </span>
                <span className="status-snoozed">
                  💤 SNOOZED / COOLDOWN
                </span>
                {followUpTimeRemaining && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "0.22rem 0.7rem",
                      borderRadius: "9999px",
                      fontSize: "0.82rem",
                      fontWeight: 700,
                      background: followUpTimeRemaining.bg,
                      color: followUpTimeRemaining.color,
                      border: `1px solid ${followUpTimeRemaining.border}`
                    }}
                  >
                    <span>{followUpTimeRemaining.icon}</span>
                    <span>{followUpTimeRemaining.text}</span>
                  </span>
                )}
              </div>
              {lead.snoozeReason && (
                <div style={{ fontSize: "0.85rem", color: "var(--text2)", marginTop: "0.25rem" }}>
                  <strong>Reason:</strong> {lead.snoozeReason}
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--text3)", marginTop: "0.2rem" }}>
              No follow-up appointment scheduled.
            </div>
          )}

          {lead.nextAction && (
            <div style={{ fontSize: "0.85rem", color: "var(--text2)", marginTop: "0.25rem" }}>
              <strong>Next Action:</strong> {lead.nextAction}
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          {!lead.followUpDate && lead.snoozedUntil && new Date(lead.snoozedUntil) > new Date() && (
            <button
              type="button"
              className="btn btn-outline"
              style={{ color: "#38bdf8", borderColor: "rgba(56, 189, 248, 0.4)", fontWeight: 700 }}
              onClick={handleUnsnooze}
              title="Wake up lead and return to calling queue"
            >
              ⚡ Wake Up / Unsnooze
            </button>
          )}
          {lead.followUpDate && (
            <>
              <button
                type="button"
                className="btn btn-outline"
                style={{ color: "#059669", borderColor: "rgba(16, 185, 129, 0.4)", fontWeight: 700 }}
                onClick={handleMarkDone}
                title="Mark follow-up completed and clear appointment"
              >
                ✓ Mark Done
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ color: "var(--danger)", borderColor: "rgba(239, 68, 68, 0.4)", fontWeight: 700 }}
                onClick={handleClearFollowUp}
                title="Wipe follow-up date and time"
              >
                ✕ Clear Follow-up
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setShowRescheduleModal(true);
              setRescheduleDate(
                lead.followUpDate ? new Date(lead.followUpDate).toISOString().split("T")[0] : ""
              );
              setRescheduleTime(lead.followUpTime || "11:00");
            }}
          >
            ✏️ {lead.followUpDate || (lead.snoozedUntil && new Date(lead.snoozedUntil) > new Date()) ? "Quick Reschedule" : "+ Schedule Follow-up"}
          </button>
        </div>
      </div>

      {/* STICKY REMINDER NOTE CARD */}
      {isEditingStickyNote ? (
        <div
          className="card"
          style={{
            padding: "1rem 1.25rem",
            marginBottom: "1.5rem",
            background: "#fffbeb",
            border: "1px solid #fde68a"
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
            <span style={{ fontWeight: 800, fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "#92400e" }}>
              📌 {lead.reminderNote ? "Edit Pinned Reminder Note" : "Add Pinned Reminder Note"}
            </span>
          </div>
          <textarea
            value={stickyNoteText}
            onChange={(e) => setStickyNoteText(e.target.value)}
            placeholder="Type crucial student facts to remember on every call (e.g., student only available after 6 PM, parent decides fee, requested weekend batch)..."
            style={{
              width: "100%",
              minHeight: "75px",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid #f59e0b",
              background: "#ffffff",
              fontSize: "0.92rem",
              color: "#1e293b",
              marginBottom: "0.5rem"
            }}
          />
          <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={() => setIsEditingStickyNote(false)}
              className="btn btn-outline btn-sm"
              disabled={savingStickyNote}
            >
              ✕ Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveStickyNote}
              className="btn btn-primary btn-sm"
              disabled={savingStickyNote}
            >
              {savingStickyNote ? "Saving..." : "💾 Save Note"}
            </button>
          </div>
        </div>
      ) : lead.reminderNote ? (
        <div
          className="card"
          style={{
            padding: "1rem 1.25rem",
            marginBottom: "1.5rem",
            background: "#fffbeb",
            border: "1px solid #fde68a",
            color: "#92400e"
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontWeight: 800, fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              📌 PINNED REMINDER NOTE
            </div>
            <div style={{ display: "flex", gap: "0.6rem" }}>
              <button
                type="button"
                onClick={startEditingStickyNote}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#92400e",
                  fontWeight: 600,
                  fontSize: "0.78rem",
                  cursor: "pointer",
                  textDecoration: "underline"
                }}
              >
                ✏️ Edit Note
              </button>
              <button
                type="button"
                onClick={handleClearStickyNote}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#b91c1c",
                  fontWeight: 600,
                  fontSize: "0.78rem",
                  cursor: "pointer",
                  textDecoration: "underline"
                }}
              >
                ✕ Clear
              </button>
            </div>
          </div>
          <div style={{ fontSize: "1rem", fontWeight: 600, marginTop: "0.35rem", lineHeight: 1.4 }}>
            {lead.reminderNote}
          </div>
        </div>
      ) : (
        <div style={{ marginBottom: "1rem" }}>
          <button
            type="button"
            onClick={startEditingStickyNote}
            style={{
              background: "rgba(245, 158, 11, 0.08)",
              border: "1px dashed #f59e0b",
              color: "#b45309",
              padding: "0.4rem 0.85rem",
              borderRadius: "6px",
              fontSize: "0.82rem",
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem"
            }}
          >
            <span>📌</span> + Add Pinned Reminder Note
          </button>
        </div>
      )}

      {/* TWO-COLUMN DETAILS GRID */}
      <div
        id="lead-details-section"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "1.25rem",
          marginBottom: "1.5rem"
        }}
      >
        {/* Left Column: Contact & Timeline */}
        <div className="card-padded">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
            <h3 className="section-title" style={{ marginBottom: 0 }}>📋 Contact & Timeline</h3>
            {!isEditingContact ? (
              <button
                type="button"
                onClick={startEditingContact}
                className="btn btn-outline btn-sm"
                style={{ fontSize: "0.78rem", padding: "0.25rem 0.6rem", fontWeight: 600 }}
              >
                ✏️ Edit Contact
              </button>
            ) : (
              <div style={{ display: "flex", gap: "0.4rem" }}>
                <button
                  type="button"
                  onClick={handleSaveContact}
                  disabled={savingContact}
                  className="btn btn-primary btn-sm"
                  style={{ fontSize: "0.78rem", padding: "0.25rem 0.6rem" }}
                >
                  {savingContact ? "Saving..." : "💾 Save"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingContact(false)}
                  disabled={savingContact}
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: "0.78rem", padding: "0.25rem 0.6rem" }}
                >
                  ✕ Cancel
                </button>
              </div>
            )}
          </div>

          {isEditingContact ? (
            <form onSubmit={(e) => { e.preventDefault(); handleSaveContact(); }} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Full Name *</label>
                <input
                  type="text"
                  value={contactFormData.name}
                  onChange={(e) => setContactFormData({ ...contactFormData, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Phone Number</label>
                <input
                  type="text"
                  value={contactFormData.phone}
                  onChange={(e) => setContactFormData({ ...contactFormData, phone: e.target.value })}
                  placeholder="10-digit mobile number"
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Email Address</label>
                <input
                  type="email"
                  value={contactFormData.email}
                  onChange={(e) => setContactFormData({ ...contactFormData, email: e.target.value })}
                  placeholder="student@example.com"
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Lead Source</label>
                <select
                  value={contactFormData.source}
                  onChange={(e) => setContactFormData({ ...contactFormData, source: e.target.value })}
                >
                  {contactFormData.source && !SOURCE_OPTIONS.includes(contactFormData.source) && (
                    <option value={contactFormData.source}>{contactFormData.source} (Custom / Saved)</option>
                  )}
                  {SOURCE_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Enquiry Date</label>
                <input
                  type="date"
                  value={contactFormData.enquiryDate}
                  onChange={(e) => setContactFormData({ ...contactFormData, enquiryDate: e.target.value })}
                />
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.25rem" }}>
                  <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Follow-up Schedule</label>
                  {(contactFormData.followUpDate || contactFormData.followUpTime) && (
                    <button
                      type="button"
                      onClick={() => setContactFormData({ ...contactFormData, followUpDate: "", followUpTime: "" })}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--danger)",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        padding: "0 4px"
                      }}
                      title="Clear follow-up date and time"
                    >
                      ✕ Clear Follow-up
                    </button>
                  )}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <input
                      type="date"
                      value={contactFormData.followUpDate}
                      onChange={(e) => setContactFormData({ ...contactFormData, followUpDate: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <input
                      type="time"
                      value={contactFormData.followUpTime}
                      onChange={(e) => setContactFormData({ ...contactFormData, followUpTime: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setIsEditingContact(false)}
                  className="btn btn-outline btn-sm"
                  disabled={savingContact}
                >
                  ✕ Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={savingContact}
                >
                  {savingContact ? "Saving..." : "💾 Save Changes"}
                </button>
              </div>
            </form>
          ) : (
            <div>
              <div className="detail-row">
                <span className="detail-label">Lead Name</span>
                <span className="detail-value">{lead.name}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Phone</span>
                <span className="detail-value">{lead.phone || "—"}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Email</span>
                <span className="detail-value">{lead.email || "—"}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Lead Scope</span>
                <span className="detail-value">
                  {lead.leadScope === "colleague_lead" ? (
                    <span style={{ color: "#9333ea", fontWeight: 700 }}>
                      👥 Colleague Lead ({lead.colleagueName || "Teammate"})
                    </span>
                  ) : (
                    <span>👤 My Active Pipeline</span>
                  )}
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Lead Source</span>
                <span className="detail-value">{lead.source}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Enquiry Date</span>
                <span className="detail-value">{formatDateDisplay(lead.enquiryDate)}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Follow-up Date</span>
                <span className="detail-value" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  {formatFollowUpDateDisplay(lead.followUpDate)}
                  {lead.followUpDate && (
                    <button
                      type="button"
                      onClick={handleClearFollowUp}
                      style={{
                        background: "rgba(239, 68, 68, 0.1)",
                        color: "var(--danger)",
                        border: "1px solid rgba(239, 68, 68, 0.28)",
                        borderRadius: "4px",
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        padding: "1px 6px",
                        cursor: "pointer"
                      }}
                      title="Clear follow-up schedule"
                    >
                      ✕ Clear
                    </button>
                  )}
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Follow-up Time</span>
                <span className="detail-value" style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                  <span>{formatTime12(lead.followUpTime) || "—"}</span>
                  {lead.followUpDate && followUpTimeRemaining && (
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        padding: "2px 7px",
                        borderRadius: "4px",
                        background: followUpTimeRemaining.bg,
                        color: followUpTimeRemaining.color,
                        border: `1px solid ${followUpTimeRemaining.border}`,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px"
                      }}
                    >
                      {followUpTimeRemaining.icon} {followUpTimeRemaining.text}
                    </span>
                  )}
                </span>
              </div>
              {!lead.followUpDate && lead.snoozedUntil && new Date(lead.snoozedUntil) > new Date() && (
                <div className="detail-row">
                  <span className="detail-label">Snoozed Cooldown</span>
                  <span className="detail-value" style={{ color: "#38bdf8", fontWeight: 700 }}>
                    Until {formatDateDisplay(lead.snoozedUntil)} ({Math.max(1, Math.ceil((new Date(lead.snoozedUntil) - new Date()) / (1000 * 60 * 60 * 24)))}d left)
                  </span>
                </div>
              )}

              {lead.leadScope === "colleague_lead" && (
                <div style={{ marginTop: "0.85rem", padding: "0.65rem 0.85rem", background: "rgba(168, 85, 247, 0.08)", borderRadius: "8px", border: "1px dashed #d8b4fe" }}>
                  <div style={{ fontSize: "0.82rem", color: "#7c3aed", fontWeight: 600, marginBottom: "0.45rem" }}>
                    ℹ️ Colleague's lead assigned to <strong>{lead.colleagueName || "Teammate"}</strong>. It is held separately from your daily calling queue.
                  </div>
                  <button
                    type="button"
                    onClick={handleClaimLead}
                    className="btn btn-sm"
                    style={{
                      background: "linear-gradient(135deg, #9333ea 0%, #7c3aed 100%)",
                      color: "#ffffff",
                      border: "none",
                      fontWeight: 700,
                      width: "100%",
                      justifyContent: "center"
                    }}
                  >
                    ⚡ Claim Lead & Transfer to My Pipeline
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Status & Sales Outcomes */}
        <div className="card-padded">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
            <h3 className="section-title" style={{ marginBottom: 0 }}>🎯 Sales Strategy & Metrics</h3>
            {!isEditingSales ? (
              <button
                type="button"
                onClick={startEditingSales}
                className="btn btn-outline btn-sm"
                style={{ fontSize: "0.78rem", padding: "0.25rem 0.6rem", fontWeight: 600 }}
              >
                ✏️ Edit Strategy
              </button>
            ) : (
              <div style={{ display: "flex", gap: "0.4rem" }}>
                <button
                  type="button"
                  onClick={handleSaveSales}
                  disabled={savingSales}
                  className="btn btn-primary btn-sm"
                  style={{ fontSize: "0.78rem", padding: "0.25rem 0.6rem" }}
                >
                  {savingSales ? "Saving..." : "💾 Save"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingSales(false)}
                  disabled={savingSales}
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: "0.78rem", padding: "0.25rem 0.6rem" }}
                >
                  ✕ Cancel
                </button>
              </div>
            )}
          </div>

          {isEditingSales ? (
            <form onSubmit={(e) => { e.preventDefault(); handleSaveSales(); }} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Lead Quality</label>
                <select
                  value={salesFormData.quality}
                  onChange={(e) => setSalesFormData({ ...salesFormData, quality: e.target.value })}
                >
                  <option value="Hot Lead">🔥 Hot Lead</option>
                  <option value="Warm Lead">⚡ Warm Lead</option>
                  <option value="Cold Lead">❄️ Cold Lead</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Priority Level</label>
                <select
                  value={salesFormData.priority}
                  onChange={(e) => setSalesFormData({ ...salesFormData, priority: Number(e.target.value) })}
                >
                  <option value={1}>🔴 P1 (Urgent - Follow up immediately)</option>
                  <option value={2}>🟠 P2 (High Priority)</option>
                  <option value={3}>🟡 P3 (Normal)</option>
                  <option value={4}>🔵 P4 (Low)</option>
                  <option value={5}>⚪ P5 (Lowest)</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Next Planned Action</label>
                <input
                  type="text"
                  placeholder="e.g. Call back at 3 PM with course brochure"
                  value={salesFormData.nextAction}
                  onChange={(e) => setSalesFormData({ ...salesFormData, nextAction: e.target.value })}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", textTransform: "uppercase" }}>Lost Reason (if lead declined/lost)</label>
                <input
                  type="text"
                  placeholder="e.g. High fee, joined competitor, not interested"
                  value={salesFormData.lostReason}
                  onChange={(e) => setSalesFormData({ ...salesFormData, lostReason: e.target.value })}
                />
              </div>

              {/* Protected Customer Audit Data Notice */}
              <div
                style={{
                  background: "var(--surface2)",
                  border: "1px dashed var(--border)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.75rem",
                  marginTop: "0.25rem",
                  fontSize: "0.8rem"
                }}
              >
                <div style={{ fontWeight: 700, color: "var(--text2)", marginBottom: "0.35rem", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <span>🔒</span> System Protected Customer Audit Data (Read-only)
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.4rem", color: "var(--text3)", fontSize: "0.78rem" }}>
                  <div>Calls: <strong style={{ color: "var(--text)" }}>{lead.callCount || 0}</strong></div>
                  <div>Talk Time: <strong style={{ color: "#059669" }}>{formatDuration(lead.totalTalkTime)}</strong></div>
                  <div style={{ gridColumn: "span 2" }}>Last Outcome: <strong style={{ color: "var(--text)" }}>{lead.lastOutcome || "No calls yet"}</strong></div>
                </div>
              </div>

              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setIsEditingSales(false)}
                  className="btn btn-outline btn-sm"
                  disabled={savingSales}
                >
                  ✕ Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={savingSales}
                >
                  {savingSales ? "Saving..." : "💾 Save Strategy"}
                </button>
              </div>
            </form>
          ) : (
            <div>
              <div className="detail-row">
                <span className="detail-label">Quality & Priority</span>
                <span className="detail-value" style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                  <span className={`badge badge-${lead.quality === "Hot Lead" ? "hot" : lead.quality === "Cold Lead" ? "cold" : "warm"}`} style={{ fontSize: "0.72rem" }}>
                    {lead.quality}
                  </span>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      background:
                        lead.priority === 1
                          ? "#dc2626"
                          : lead.priority === 2
                          ? "#ea580c"
                          : lead.priority === 3
                          ? "#f59e0b"
                          : "#64748b",
                      color: "#fff",
                      padding: "0.1rem 0.4rem",
                      borderRadius: "9999px",
                      fontWeight: 700
                    }}
                  >
                    P{lead.priority}
                  </span>
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Next Action</span>
                <span className="detail-value">{lead.nextAction || "—"}</span>
              </div>
              {lead.lostReason && (
                <div className="detail-row">
                  <span className="detail-label" style={{ color: "var(--danger)" }}>
                    Lost Reason
                  </span>
                  <span className="detail-value" style={{ color: "var(--danger)" }}>
                    {lead.lostReason}
                  </span>
                </div>
              )}

              {/* Protected Customer Audit Metrics */}
              <div style={{ marginTop: "0.6rem", paddingTop: "0.6rem", borderTop: "1px dashed var(--border)" }}>
                <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--text3)", letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "0.4rem", display: "flex", alignItems: "center", gap: "0.3rem" }}>
                  <span>🔒</span> Call & System Audit (Protected)
                </div>
                <div className="detail-row">
                  <span className="detail-label">Total Calls</span>
                  <span className="detail-value" style={{ color: "var(--accent)" }}>
                    {lead.callCount || 0} calls
                  </span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Total Talk Time</span>
                  <span className="detail-value" style={{ color: "#059669", fontWeight: 700 }}>
                    {formatDuration(lead.totalTalkTime)}
                  </span>
                </div>
                {lead.lastCallDuration > 0 && (
                  <div className="detail-row">
                    <span className="detail-label">Last Call Duration</span>
                    <span className="detail-value">{formatDuration(lead.lastCallDuration)}</span>
                  </div>
                )}
                <div className="detail-row">
                  <span className="detail-label">Last Call Outcome</span>
                  <span className="detail-value">{lead.lastOutcome || "No calls yet"}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Created At</span>
                  <span className="detail-value">{formatDateTimeDisplay(lead.createdAt)}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Last Updated</span>
                  <span className="detail-value">{formatDateTimeDisplay(lead.updatedAt)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ENROLLED COURSES & FINANCIAL BREAKDOWN */}
      <div className="card-padded" style={{ marginBottom: "1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap", gap: "0.5rem" }}>
          <h3 className="section-title" style={{ marginBottom: 0 }}>
            📚 Enrolled Courses & Fee Breakdown
          </h3>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {!isEditingCourses ? (
              <>
                <button
                  type="button"
                  onClick={startEditingCourses}
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: "0.8rem", padding: "0.3rem 0.65rem", fontWeight: 600 }}
                >
                  ✏️ Inline Edit Courses
                </button>
                <Link
                  to={`/edit/${lead._id}`}
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: "0.8rem", padding: "0.3rem 0.65rem", color: "var(--text3)" }}
                  title="Open full editing page"
                >
                  Full Form ↗
                </Link>
              </>
            ) : (
              <div style={{ display: "flex", gap: "0.4rem" }}>
                <button
                  type="button"
                  onClick={handleSaveCourses}
                  disabled={savingCourses}
                  className="btn btn-primary btn-sm"
                  style={{ fontSize: "0.8rem", padding: "0.3rem 0.75rem" }}
                >
                  {savingCourses ? "Saving..." : "💾 Save Courses & Fees"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingCourses(false)}
                  disabled={savingCourses}
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: "0.8rem", padding: "0.3rem 0.65rem" }}
                >
                  ✕ Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {isEditingCourses ? (
          <div style={{ marginTop: "0.75rem" }}>
            <CourseSelector
              selectedCourses={coursesEdit}
              onChangeCourses={setCoursesEdit}
              discountType={discountTypeEdit}
              onChangeDiscountType={setDiscountTypeEdit}
              discountValue={discountValueEdit}
              onChangeDiscountValue={setDiscountValueEdit}
              paidAmount={paidAmountEdit}
              onChangePaidAmount={setPaidAmountEdit}
              remainingDueDate={remainingDueDateEdit}
              onChangeRemainingDueDate={setRemainingDueDateEdit}
              paymentNotes={paymentNotesEdit}
              onChangePaymentNotes={setPaymentNotesEdit}
            />
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "1rem", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setIsEditingCourses(false)}
                className="btn btn-outline btn-sm"
                disabled={savingCourses}
              >
                ✕ Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCourses}
                className="btn btn-primary btn-sm"
                disabled={savingCourses}
              >
                {savingCourses ? "Saving..." : "💾 Save Courses & Fee Structure"}
              </button>
            </div>
          </div>
        ) : (!lead.enrolledCourses || lead.enrolledCourses.length === 0) ? (
          <div style={{ padding: "0.5rem 0" }}>
            <p style={{ fontSize: "0.88rem", color: "var(--text3)", marginBottom: "0.75rem" }}>
              No courses enrolled yet. You can add courses directly without navigating away.
            </p>
            <button
              type="button"
              onClick={startEditingCourses}
              className="btn btn-outline btn-sm"
              style={{ fontWeight: 600 }}
            >
              + Add / Select Courses
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {lead.enrolledCourses.map((c, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "0.4rem 0",
                  borderBottom: "1px dashed var(--border)",
                  fontSize: "0.92rem"
                }}
              >
                <span style={{ fontWeight: 600 }}>• {c.courseName}</span>
                <span style={{ fontWeight: 700 }}>{formatRupees(c.fee)}</span>
              </div>
            ))}

            <div
              style={{
                marginTop: "0.5rem",
                paddingTop: "0.75rem",
                borderTop: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: "0.3rem"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem" }}>
                <span style={{ color: "var(--text2)" }}>Total Course Fee:</span>
                <span style={{ fontWeight: 600 }}>{formatRupees(lead.totalFee)}</span>
              </div>

              {lead.discountType !== "none" && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "0.9rem",
                    color: "#059669",
                    fontWeight: 600
                  }}
                >
                  <span>
                    Discount Applied ({lead.discountType === "percentage" ? `${lead.discountValue}%` : `Flat ₹${lead.discountValue}`}):
                  </span>
                  <span>- {formatRupees(lead.totalFee - lead.finalFee)}</span>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "1.15rem",
                  fontWeight: 800,
                  color: "var(--accent)",
                  marginTop: "0.25rem",
                  paddingTop: "0.25rem",
                  borderTop: "2px solid var(--border)"
                }}
              >
                <span>Final Payable Fee:</span>
                <span>{formatRupees(lead.finalFee)}</span>
              </div>
            </div>

            {/* PAYMENT & TOKEN INSTALLMENT STATUS */}
            <div
              style={{
                marginTop: "1.25rem",
                padding: "1rem",
                borderRadius: "8px",
                background: "var(--surface2)",
                border: "1px solid var(--border)"
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "0.75rem",
                  flexWrap: "wrap",
                  gap: "0.5rem"
                }}
              >
                <div>
                  <h4 style={{ margin: 0, fontSize: "0.95rem", fontWeight: 700, color: "var(--text)" }}>
                    💰 Payment & Token Tracking
                  </h4>
                  <div style={{ fontSize: "0.75rem", color: "var(--text2)" }}>
                    Real-time payment progress, token status, and remaining balance
                  </div>
                </div>

                <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      padding: "0.2rem 0.6rem",
                      borderRadius: "9999px",
                      background:
                        lead.paymentStatus === "Fully Paid"
                          ? "rgba(16, 185, 129, 0.15)"
                          : (lead.paidAmount || 0) > 0
                          ? "rgba(245, 158, 11, 0.15)"
                          : "var(--surface)",
                      color:
                        lead.paymentStatus === "Fully Paid"
                          ? "#059669"
                          : (lead.paidAmount || 0) > 0
                          ? "#d97706"
                          : "var(--text3)",
                      border: `1px solid ${
                        lead.paymentStatus === "Fully Paid"
                          ? "#6ee7b7"
                          : (lead.paidAmount || 0) > 0
                          ? "#fcd34d"
                          : "var(--border)"
                      }`
                    }}
                  >
                    {lead.paymentStatus === "Fully Paid"
                      ? "🟢 Fully Paid (100%)"
                      : (lead.paidAmount || 0) > 0
                      ? `🟡 Token / Partial Paid (${lead.finalFee > 0 ? Math.round(((lead.paidAmount || 0) / lead.finalFee) * 100) : 0}%)`
                      : "⚪ Unpaid (0%)"}
                  </span>

                  <button
                    type="button"
                    onClick={handleOpenPaymentModal}
                    className="btn btn-primary btn-sm"
                    style={{
                      fontSize: "0.78rem",
                      padding: "0.25rem 0.65rem",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem"
                    }}
                  >
                    💰 Record Payment
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              {lead.finalFee > 0 && (
                <div style={{ marginBottom: "1rem" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.78rem",
                      color: "var(--text2)",
                      marginBottom: "0.3rem"
                    }}
                  >
                    <span>
                      Collected: <strong>{formatRupees(lead.paidAmount || 0)}</strong>
                    </span>
                    <span>
                      Target: <strong>{formatRupees(lead.finalFee)}</strong>
                    </span>
                  </div>
                  <div
                    style={{
                      width: "100%",
                      height: "8px",
                      borderRadius: "9999px",
                      background: "var(--border)",
                      overflow: "hidden"
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${Math.min(100, Math.round(((lead.paidAmount || 0) / (lead.finalFee || 1)) * 100))}%`,
                        background:
                          (lead.paidAmount || 0) >= lead.finalFee
                            ? "#10b981"
                            : (lead.paidAmount || 0) > 0
                            ? "#f59e0b"
                            : "var(--border)",
                        transition: "width 0.3s ease"
                      }}
                    />
                  </div>
                </div>
              )}

              {/* 3 Metric Summary Boxes */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                  gap: "0.6rem"
                }}
              >
                <div
                  style={{
                    padding: "0.6rem 0.8rem",
                    borderRadius: "6px",
                    background: "var(--surface)",
                    border: "1px solid var(--border)"
                  }}
                >
                  <div style={{ fontSize: "0.72rem", color: "var(--text3)", textTransform: "uppercase", fontWeight: 700 }}>
                    Paid Amount
                  </div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "#059669" }}>
                    {formatRupees(lead.paidAmount || 0)}
                  </div>
                </div>

                <div
                  style={{
                    padding: "0.6rem 0.8rem",
                    borderRadius: "6px",
                    background: "var(--surface)",
                    border: "1px solid var(--border)"
                  }}
                >
                  <div style={{ fontSize: "0.72rem", color: "var(--text3)", textTransform: "uppercase", fontWeight: 700 }}>
                    Remaining Due
                  </div>
                  <div
                    style={{
                      fontSize: "1.1rem",
                      fontWeight: 800,
                      color: (lead.balanceAmount || 0) > 0 ? "#dc2626" : "#059669"
                    }}
                  >
                    {formatRupees(lead.balanceAmount || 0)}
                  </div>
                </div>

                <div
                  style={{
                    padding: "0.6rem 0.8rem",
                    borderRadius: "6px",
                    background: "var(--surface)",
                    border: "1px solid var(--border)"
                  }}
                >
                  <div style={{ fontSize: "0.72rem", color: "var(--text3)", textTransform: "uppercase", fontWeight: 700 }}>
                    Balance Due Date
                  </div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text)" }}>
                    {lead.remainingDueDate
                      ? formatDateDisplay(lead.remainingDueDate)
                      : ((lead.balanceAmount || 0) > 0 ? "Not Scheduled" : "All Paid ✓")}
                  </div>
                </div>
              </div>

              {lead.paymentNotes && (
                <div
                  style={{
                    marginTop: "0.65rem",
                    fontSize: "0.8rem",
                    color: "var(--text2)",
                    background: "var(--surface)",
                    padding: "0.4rem 0.75rem",
                    borderRadius: "6px",
                    border: "1px solid var(--border)"
                  }}
                >
                  📝 <strong>Payment Notes:</strong> {lead.paymentNotes}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 📝 INTERACTION HISTORY & CALL LOGGING (PERMANENT HISTORY) */}
      <div className="card-padded" style={{ marginBottom: "2rem" }}>
        <div className="section-title">
          <span>📝</span>
          <span>Interaction History</span>
          <span
            style={{
              fontSize: "0.8rem",
              background: "var(--surface2)",
              border: "1px solid var(--border)",
              color: "var(--text)",
              padding: "0.15rem 0.55rem",
              borderRadius: "9999px"
            }}
          >
            {sortedComments.length} interactions
          </span>
        </div>

        <p style={{ fontSize: "0.85rem", color: "var(--text2)", marginBottom: "1rem" }}>
          Permanent interaction log. Adding interactions appends with unique IDs and preserves the timeline.
        </p>

        {/* Add Interaction Box */}
        <form
          onSubmit={handleAddComment}
          style={{
            background: "var(--surface2)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: "1rem",
            marginBottom: "1.5rem"
          }}
        >
          <div style={{ fontWeight: 700, fontSize: "0.92rem", marginBottom: "0.5rem" }}>
            Log New Interaction / Call
          </div>

          <div style={{ marginBottom: "0.75rem" }}>
            <label style={{ fontSize: "0.8rem", color: "var(--text2)", display: "block", marginBottom: "0.35rem" }}>
              Call Outcome:
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
              {outcomeOptions.map((out) => (
                <button
                  key={out}
                  type="button"
                  className={`pill-btn ${selectedOutcome === out ? "active" : ""}`}
                  onClick={() => setSelectedOutcome(out)}
                >
                  {out}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: "0.75rem" }}>
            <textarea
              placeholder="What did the student say? Enter call summary, objections, or fee negotiation details..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              required
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
            {lead?.leadId ? (
              <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem", color: "#38bdf8", fontWeight: 600, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={syncCommentToOfficial}
                  onChange={(e) => setSyncCommentToOfficial(e.target.checked)}
                  style={{ accentColor: "#38bdf8", cursor: "pointer" }}
                />
                <span>🔄 Also Sync Comment to Official CRM (#{lead.leadId})</span>
              </label>
            ) : <span />}
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={addingComment || !commentText.trim()}
            >
              {addingComment ? "Saving..." : "Add Interaction"}
            </button>
          </div>
        </form>

        {/* Post-Call Immediate Follow-up Scheduler Box */}
        {showFollowUpPrompt && (
          <div
            style={{
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              borderRadius: "var(--radius)",
              padding: "1rem",
              marginBottom: "1.5rem",
              animation: "fadeIn 0.2s ease"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontWeight: 700, color: "#065f46", fontSize: "0.92rem" }}>
                📅 Schedule Next Follow-up for this lead?
              </span>
              <button
                type="button"
                style={{ background: "transparent", border: "none", cursor: "pointer", color: "#065f46" }}
                onClick={() => setShowFollowUpPrompt(false)}
              >
                ✕ Dismiss
              </button>
            </div>

            <div className="form-row" style={{ marginTop: "0.75rem", marginBottom: "0.5rem" }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ color: "#065f46" }}>Next Follow-up Date</label>
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ color: "#065f46" }}>Follow-up Time</label>
                <input
                  type="time"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowFollowUpPrompt(false)}
              >
                Skip For Now
              </button>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={handlePostCallSchedule}
                disabled={scheduling || !schedDate}
              >
                {scheduling ? "Saving..." : "Set Next Follow-up"}
              </button>
            </div>
          </div>
        )}

        {/* Existing Comments List */}
        {sortedComments.length === 0 ? (
          <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--text3)", fontSize: "0.9rem" }}>
            No interactions recorded yet. Log your first call above.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
            {sortedComments.map((comment, index) => {
              const isLatest = index === 0;
              const isToday = isTodayDate(comment.addedAt);
              const isEditing = editingCommentId === comment.commentId;

              return (
                <div key={comment.commentId} className="comment-bubble">
                  {isEditing ? (
                    // Inline Edit Form
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.88rem", marginBottom: "0.5rem" }}>
                        Edit Interaction
                      </div>
                      <div style={{ marginBottom: "0.5rem" }}>
                        <label style={{ fontSize: "0.75rem", color: "var(--text2)" }}>Outcome:</label>
                        <select
                          value={editCommentOutcome}
                          onChange={(e) => setEditCommentOutcome(e.target.value)}
                          style={{ width: "100%", padding: "0.4rem", marginTop: "0.2rem" }}
                        >
                          <option value="">(No Outcome)</option>
                          {outcomeOptions.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        value={editCommentText}
                        onChange={(e) => setEditCommentText(e.target.value)}
                        style={{ width: "100%", padding: "0.5rem", minHeight: "75px" }}
                      />
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setEditingCommentId(null)}
                          disabled={savingCommentEdit}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleSaveCommentEdit(comment.commentId)}
                          disabled={savingCommentEdit}
                        >
                          {savingCommentEdit ? "Saving..." : "Save Edit"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    // Normal Display
                    <div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: "0.4rem",
                          flexWrap: "wrap",
                          gap: "0.4rem"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                          {isLatest && (
                            <span
                              style={{
                                fontSize: "0.7rem",
                                fontWeight: 800,
                                background: "var(--accent)",
                                color: "#ffffff",
                                padding: "0.1rem 0.45rem",
                                borderRadius: "9999px"
                              }}
                            >
                              LATEST
                            </span>
                          )}
                          {isToday && (
                            <span
                              style={{
                                fontSize: "0.7rem",
                                fontWeight: 800,
                                background: "#059669",
                                color: "#ffffff",
                                padding: "0.1rem 0.45rem",
                                borderRadius: "9999px"
                              }}
                            >
                              TODAY
                            </span>
                          )}
                          {comment.outcome && (
                            <span
                              style={{
                                fontSize: "0.75rem",
                                fontWeight: 700,
                                background: "var(--surface)",
                                border: "1px solid var(--border)",
                                padding: "0.15rem 0.5rem",
                                borderRadius: "var(--radius-sm)",
                                color: "var(--text)"
                              }}
                            >
                              {comment.outcome}
                            </span>
                          )}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                          <span style={{ fontSize: "0.75rem", color: "var(--text3)" }}>
                            {formatDateTimeDisplay(comment.addedAt)}
                          </span>

                          <button
                            type="button"
                            style={{
                              background: "transparent",
                              border: "none",
                              cursor: "pointer",
                              fontSize: "0.78rem",
                              color: "var(--text2)"
                            }}
                            title="Edit interaction"
                            onClick={() => {
                              setEditingCommentId(comment.commentId);
                              setEditCommentText(comment.text);
                              setEditCommentOutcome(comment.outcome || "");
                            }}
                          >
                            ✏️ Edit
                          </button>

                          <button
                            type="button"
                            style={{
                              background: "transparent",
                              border: "none",
                              cursor: "pointer",
                              fontSize: "0.78rem",
                              color: "var(--danger)"
                            }}
                            title="Delete interaction"
                            onClick={() => setCommentToDelete(comment)}
                          >
                            🗑
                          </button>
                        </div>
                      </div>

                      <p style={{ fontSize: "0.92rem", color: "var(--text)", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                        {comment.text}
                      </p>

                      {comment.updatedAt &&
                        new Date(comment.updatedAt).getTime() !== new Date(comment.addedAt).getTime() && (
                          <div style={{ fontSize: "0.72rem", color: "var(--text3)", marginTop: "0.35rem", fontStyle: "italic" }}>
                            Edited on {formatDateTimeDisplay(comment.updatedAt)}
                          </div>
                        )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* QUICK RESCHEDULE MODAL */}
      {showRescheduleModal && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <h3 style={{ fontSize: "1.15rem", fontWeight: 700, marginBottom: "0.5rem" }}>
              ✏️ Reschedule Next Follow-up
            </h3>
            <p style={{ fontSize: "0.85rem", color: "var(--text2)", marginBottom: "1rem" }}>
              Update follow-up appointment for <strong>{lead.name}</strong>
            </p>

            <div className="form-group">
              <label>Follow-up Date</label>
              <input
                type="date"
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Follow-up Time</label>
              <input
                type="time"
                value={rescheduleTime}
                onChange={(e) => setRescheduleTime(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "1.25rem" }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ color: "var(--danger)", borderColor: "rgba(239, 68, 68, 0.4)" }}
                onClick={handleClearFollowUp}
                disabled={savingReschedule}
              >
                ✕ Clear Follow-up
              </button>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowRescheduleModal(false)}
                  disabled={savingReschedule}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveReschedule}
                  disabled={savingReschedule}
                >
                  {savingReschedule ? "Saving..." : "Save Schedule"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE COMMENT CONFIRMATION MODAL */}
      {commentToDelete && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <h3 style={{ fontSize: "1.15rem", fontWeight: 700, marginBottom: "0.5rem", color: "var(--danger)" }}>
              🗑 Delete Interaction?
            </h3>
            <p style={{ fontSize: "0.9rem", color: "var(--text)", marginBottom: "1rem", lineHeight: 1.4 }}>
              Delete this interaction permanently?
            </p>
            <div
              style={{
                background: "var(--surface2)",
                padding: "0.75rem",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.85rem",
                marginBottom: "1.25rem",
                fontStyle: "italic"
              }}
            >
              "{commentToDelete.text.slice(0, 100)}..."
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCommentToDelete(null)}
                disabled={deletingComment}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDeleteCommentConfirm}
                disabled={deletingComment}
              >
                {deletingComment ? "Deleting..." : "Delete Interaction"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE LEAD CONFIRMATION MODAL */}
      {showDeleteLeadModal && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <h3 style={{ fontSize: "1.15rem", fontWeight: 700, marginBottom: "0.5rem", color: "var(--danger)" }}>
              🗑 Confirm Lead Deletion
            </h3>
            <p style={{ fontSize: "0.92rem", color: "var(--text)", marginBottom: "1rem", lineHeight: 1.4 }}>
              Delete <strong>{lead.name}</strong> and all associated interaction history?
            </p>
            <div
              style={{
                background: "var(--danger-bg)",
                color: "var(--danger)",
                padding: "0.75rem",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.8rem",
                marginBottom: "1.25rem"
              }}
            >
              ⚠️ Warning: All {lead.comments?.length || 0} interaction notes, call histories, and fee records will be permanently deleted.
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowDeleteLeadModal(false)}
                disabled={deletingLead}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDeleteLeadConfirm}
                disabled={deletingLead}
              >
                {deletingLead ? "Deleting..." : "Delete Lead"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RECORD PAYMENT MODAL */}
      {showPaymentModal && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: "460px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, margin: 0 }}>
                💰 Record Payment for {lead.name}
              </h3>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                style={{ background: "none", border: "none", fontSize: "1.1rem", cursor: "pointer", color: "var(--text2)" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePayment}>
              {/* Lead & Course Overview */}
              <div
                style={{
                  background: "var(--surface2)",
                  padding: "0.75rem",
                  borderRadius: "6px",
                  fontSize: "0.82rem",
                  marginBottom: "1rem",
                  border: "1px solid var(--border)"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                  <span style={{ color: "var(--text2)" }}>Total Final Fee:</span>
                  <strong>{formatRupees(lead.finalFee)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                  <span style={{ color: "var(--text2)" }}>Already Paid:</span>
                  <span style={{ color: "#059669", fontWeight: 600 }}>{formatRupees(lead.paidAmount || 0)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--text2)" }}>Current Balance Due:</span>
                  <span style={{ color: "#dc2626", fontWeight: 700 }}>{formatRupees(lead.balanceAmount || 0)}</span>
                </div>
              </div>

              {/* Mode: Incremental (Add to paid) vs Absolute */}
              <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.85rem" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${isIncrementalPayment ? "btn-primary" : "btn-outline"}`}
                  onClick={() => setIsIncrementalPayment(true)}
                  style={{ flex: 1, fontSize: "0.78rem" }}
                >
                  ➕ Add New Payment
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${!isIncrementalPayment ? "btn-primary" : "btn-outline"}`}
                  onClick={() => setIsIncrementalPayment(false)}
                  style={{ flex: 1, fontSize: "0.78rem" }}
                >
                  ✏️ Set Total Paid
                </button>
              </div>

              {/* Payment Amount */}
              <div className="form-group">
                <label>
                  {isIncrementalPayment ? "Payment Received This Time (₹) *" : "New Total Paid Amount (₹) *"}
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  placeholder="e.g. 5000"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  autoFocus
                />
                {/* Quick Presets */}
                <div style={{ display: "flex", gap: "0.35rem", marginTop: "0.35rem", flexWrap: "wrap" }}>
                  {[
                    { label: "₹2,000 Token", val: 2000 },
                    { label: "₹5,000 Token", val: 5000 },
                    { label: "50% Half", val: isIncrementalPayment ? Math.max(0, Math.round((lead.finalFee * 0.5) - (lead.paidAmount || 0))) : Math.round(lead.finalFee * 0.5) },
                    { label: "Clear Balance", val: isIncrementalPayment ? (lead.balanceAmount || 0) : lead.finalFee }
                  ].map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPaymentAmount(p.val)}
                      style={{
                        fontSize: "0.72rem",
                        padding: "0.15rem 0.45rem",
                        borderRadius: "4px",
                        border: "1px solid var(--border)",
                        background: "var(--surface)",
                        color: "var(--text)",
                        cursor: "pointer",
                        fontWeight: 600
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Course attribution if lead has multiple */}
              {lead.enrolledCourses && lead.enrolledCourses.length > 1 && (
                <div className="form-group">
                  <label>Apply Payment to Course</label>
                  <select
                    value={paymentCourseName}
                    onChange={(e) => setPaymentCourseName(e.target.value)}
                  >
                    <option value="">All / General Course Fee</option>
                    {lead.enrolledCourses.map((c) => (
                      <option key={c.courseId} value={c.courseName}>
                        {c.courseName} (Fee: ₹{c.fee})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Expected Remaining Balance Due Date */}
              <div className="form-group">
                <label>Expected Remaining Balance Due Date</label>
                <input
                  type="date"
                  value={paymentDueDate}
                  onChange={(e) => setPaymentDueDate(e.target.value)}
                />
                <span style={{ fontSize: "0.72rem", color: "var(--text3)", display: "block", marginTop: "2px" }}>
                  When the student promised to pay the next installment or balance.
                </span>
              </div>

              {/* Payment Mode / Notes */}
              <div className="form-group">
                <label>Payment Mode / Reference Notes</label>
                <input
                  type="text"
                  placeholder="e.g. GPay / UPI, Netbanking txn 849320, Cash"
                  value={paymentNoteText}
                  onChange={(e) => setPaymentNoteText(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "1.25rem" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowPaymentModal(false)}
                  disabled={recordingPayment}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={recordingPayment}
                >
                  {recordingPayment ? "Saving..." : "💾 Record Payment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Manual 13-Field Official Henry Harvin CRM Sync Modal */}
      {showOfficialSyncModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(10, 15, 29, 0.78)",
            backdropFilter: "blur(5px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem"
          }}
          onClick={() => setShowOfficialSyncModal(false)}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: "680px",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "1.25rem",
              background: "var(--surface)",
              border: "1px solid rgba(56, 189, 248, 0.35)"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "1.05rem", color: "#38bdf8" }}>
                  🔄 Official Henry Harvin CRM — Manual 13-Field Sync
                </h3>
                <div style={{ fontSize: "0.78rem", color: "var(--text3)", marginTop: "0.2rem" }}>
                  Lead #{lead.leadId} • Tick only the fields you want to update in Official CRM
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowOfficialSyncModal(false)}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "0.75rem" }}>
              {CRM_POPUP_COLUMNS.map((col) => (
                <div
                  key={col.key}
                  style={{
                    gridColumn: col.type === "textarea" ? "1 / -1" : undefined,
                    padding: "0.6rem 0.75rem",
                    borderRadius: "8px",
                    border: officialChecked[col.key] ? "1px solid rgba(56, 189, 248, 0.5)" : "1px solid var(--border)",
                    background: officialChecked[col.key] ? "rgba(56, 189, 248, 0.06)" : "var(--surface2)"
                  }}
                >
                  <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.35rem", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={!!officialChecked[col.key]}
                      onChange={(e) => setOfficialChecked((prev) => ({ ...prev, [col.key]: e.target.checked }))}
                      style={{ accentColor: "#38bdf8", cursor: "pointer" }}
                    />
                    <span>{col.label}</span>
                  </label>

                  {col.type === "select" ? (
                    <select
                      className="form-control"
                      value={officialForm[col.key] || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOfficialForm((prev) => ({ ...prev, [col.key]: val }));
                        if (val) setOfficialChecked((prev) => ({ ...prev, [col.key]: true }));
                      }}
                      style={{ fontSize: "0.82rem", padding: "0.35rem 0.5rem" }}
                    >
                      <option value="">-- Select --</option>
                      {col.options.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : col.type === "textarea" ? (
                    <textarea
                      className="form-control"
                      rows={2}
                      value={officialForm[col.key] || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOfficialForm((prev) => ({ ...prev, [col.key]: val }));
                        if (val.trim()) setOfficialChecked((prev) => ({ ...prev, [col.key]: true }));
                      }}
                      placeholder="Call notes / remarks..."
                      style={{ fontSize: "0.82rem", padding: "0.4rem 0.55rem" }}
                    />
                  ) : (
                    <input
                      type={col.type}
                      className="form-control"
                      value={officialForm[col.key] || ""}
                      placeholder={col.placeholder || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOfficialForm((prev) => ({ ...prev, [col.key]: val }));
                        if (val.trim()) setOfficialChecked((prev) => ({ ...prev, [col.key]: true }));
                      }}
                      style={{ fontSize: "0.82rem", padding: "0.35rem 0.5rem" }}
                    />
                  )}
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "1rem" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowOfficialSyncModal(false)}
                disabled={syncingOfficial}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleManualOfficialSync}
                disabled={syncingOfficial}
              >
                {syncingOfficial ? "Syncing..." : "🔄 Sync Selected to Official CRM"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* AI WhatsApp Message Composer Modal */}
      {showAiWaModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(10, 15, 29, 0.78)",
            backdropFilter: "blur(5px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem"
          }}
          onClick={() => setShowAiWaModal(false)}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: "660px",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "1.25rem",
              background: "var(--surface)",
              border: "1px solid rgba(34, 197, 94, 0.4)"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "1.05rem", color: "#22c55e" }}>
                  ✨ AI Personalized WhatsApp Message
                </h3>
                <div style={{ fontSize: "0.78rem", color: "var(--text3)", marginTop: "0.2rem" }}>
                  Crafted from {lead.name}'s comments, course & follow-up schedule • Henry Harvin Education
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAiWaModal(false)}
              >
                ✕
              </button>
            </div>

            {aiWaLoading ? (
              <div style={{ padding: "2rem 1rem", textAlign: "center", color: "var(--text2)" }}>
                <div style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>🤖</div>
                <div style={{ fontWeight: 700 }}>Gemini AI is reading {lead.name}'s comments & history...</div>
                <div style={{ fontSize: "0.8rem", color: "var(--text3)", marginTop: "0.25rem" }}>
                  Structuring a personalized WhatsApp message with *bold* & _italic_ formatting
                </div>
              </div>
            ) : aiWaError ? (
              <div style={{ padding: "1rem", borderRadius: "8px", background: "rgba(239, 68, 68, 0.1)", color: "#f87171", fontSize: "0.85rem" }}>
                ⚠️ {aiWaError}
              </div>
            ) : (
              <>
                <div style={{ marginBottom: "0.75rem" }}>
                  <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text2)", display: "block", marginBottom: "0.35rem" }}>
                    Edit Message (WhatsApp *bold* & _italic_):
                  </label>
                  <textarea
                    className="form-control"
                    rows={7}
                    value={aiWaDraft}
                    onChange={(e) => setAiWaDraft(e.target.value)}
                    style={{ width: "100%", boxSizing: "border-box", fontSize: "0.85rem", lineHeight: 1.5 }}
                  />
                </div>

                {/* Multi-Instruction AI Restructure Bar */}
                <div
                  style={{
                    marginBottom: "0.85rem",
                    padding: "0.65rem 0.75rem",
                    borderRadius: "8px",
                    border: "1px solid rgba(129, 140, 248, 0.35)",
                    background: "rgba(99, 102, 241, 0.06)"
                  }}
                >
                  <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#a5b4fc", marginBottom: "0.4rem" }}>
                    ✨ Give Instructions to Restructure Message:
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", marginBottom: "0.45rem" }}>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Make it shorter, add 30% scholarship, write in Hinglish..."
                      value={aiWaInstruction}
                      onChange={(e) => setAiWaInstruction(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && aiWaInstruction.trim()) {
                          e.preventDefault();
                          handleOpenAiWhatsApp(aiWaInstruction);
                        }
                      }}
                      style={{ flex: 1, fontSize: "0.82rem", padding: "0.38rem 0.6rem" }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!aiWaInstruction.trim() || aiWaLoading}
                      onClick={() => handleOpenAiWhatsApp(aiWaInstruction)}
                    >
                      ✨ Restructure
                    </button>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem" }}>
                    {[
                      "Make it shorter & crisp",
                      "Write in friendly Hinglish",
                      "Add 30% scholarship urgency",
                      "Include official fee & EMI",
                      "Focus on placement support"
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="pill-btn"
                        style={{ fontSize: "0.72rem", padding: "0.18rem 0.5rem" }}
                        onClick={() => handleOpenAiWhatsApp(chip)}
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                </div>

                {aiWaDraft && (
                  <div style={{ marginBottom: "1rem" }}>
                    <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text3)", marginBottom: "0.3rem" }}>
                      WhatsApp Preview:
                    </div>
                    <div
                      style={{
                        padding: "0.85rem 1rem",
                        borderRadius: "10px",
                        background: "#0b141a",
                        color: "#e9edef",
                        border: "1px solid rgba(34, 197, 94, 0.25)",
                        fontSize: "0.84rem",
                        lineHeight: 1.55
                      }}
                      dangerouslySetInnerHTML={{ __html: whatsAppToHtml(aiWaDraft) }}
                    />
                  </div>
                )}
              </>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", marginTop: "1rem" }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleOpenAiWhatsApp}
                disabled={aiWaLoading}
              >
                🔄 Regenerate
              </button>

              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!aiWaDraft || aiWaLoading}
                  onClick={() => {
                    navigator.clipboard.writeText(aiWaDraft);
                    showToast("📋 Copied AI WhatsApp message!");
                  }}
                >
                  📋 Copy
                </button>
                <button
                  type="button"
                  className="btn btn-success btn-sm"
                  disabled={!aiWaDraft || aiWaLoading}
                  onClick={(e) => {
                    openWhatsAppChat(lead.phone, aiWaDraft, e);
                    setShowAiWaModal(false);
                  }}
                >
                  🚀 Send via WhatsApp Web
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

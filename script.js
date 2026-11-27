/**
 * ============================================================================
 * PHYSIOCARE CLINIC - FULL CLIENT SCRIPT (script.js)
 * ============================================================================
 * Features:
 * 1. Mobile Navigation
 * 2. Firebase Authentication
 * 3. Patient Registration / Sign In
 * 4. Dynamic Doctor Loading
 * 5. Appointment Booking
 * 6. Doctor Dashboard
 * 7. Confirm / Reject / Complete Appointment
 * 8. Patient My Bookings
 * 9. Patient Appointment Cancellation
 * 10. Firestore Realtime Updates
 * ============================================================================
 */

document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  // GLOBAL SESSION STATE
  let currentSession = null;
  let currentUserProfile = null;
  let activeRealtimeUnsubscribers = [];
  let availableDoctors = [];
  let loadedDoctorAppointments = [];

  // ==========================================================================
  // HELPER FUNCTIONS
  // ==========================================================================

  function showMessage(element, message, type = "error") {
    if (!element) return;

    element.textContent = message;
    element.style.display = "block";
    element.classList.remove("success", "error");
    element.classList.add(type);
  }

  function hideMessage(element) {
    if (!element) return;

    element.textContent = "";
    element.style.display = "none";
  }

  function clearFieldError(field) {
    if (!field) return;

    field.classList.remove("error");
    const error = field.parentElement?.querySelector(".field-error");

    if (error) error.remove();
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function getFirebaseTimestamp() {
    return firebase.firestore.FieldValue.serverTimestamp();
  }

  function getTodayDate() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }

  function formatStatus(status) {
    return String(status || "pending").toUpperCase();
  }

  function stopRealtimeListeners() {
    activeRealtimeUnsubscribers.forEach((unsubscribe) => {
      try {
        unsubscribe();
      } catch (error) {
        console.warn("Listener cleanup error:", error);
      }
    });

    activeRealtimeUnsubscribers = [];
  }

  // ==========================================================================
  // SECTION 1: PUBLIC NAVIGATION
  // ==========================================================================

  const mobileToggle = document.getElementById("mobile-toggle");
  const navMenu = document.getElementById("nav-menu");
  const navLinks = document.querySelectorAll(".nav-link");

  if (mobileToggle && navMenu) {
    mobileToggle.addEventListener("click", () => {
      const isExpanded =
        mobileToggle.getAttribute("aria-expanded") === "true";

      mobileToggle.classList.toggle("is-active");
      navMenu.classList.toggle("is-active");

      mobileToggle.setAttribute(
        "aria-expanded",
        String(!isExpanded)
      );
    });

    navLinks.forEach((link) => {
      link.addEventListener("click", () => {
        navMenu.classList.remove("is-active");
        mobileToggle.classList.remove("is-active");
        mobileToggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  // Active navigation highlight
  const sections = document.querySelectorAll("section[id]");

  function highlightNavOnScroll() {
    const scrollPosition = window.pageYOffset + 120;

    sections.forEach((section) => {
      const sectionTop = section.offsetTop;
      const sectionHeight = section.offsetHeight;
      const sectionId = section.getAttribute("id");

      if (
        scrollPosition >= sectionTop &&
        scrollPosition < sectionTop + sectionHeight
      ) {
        navLinks.forEach((link) => {
          link.classList.remove("active");

          if (link.getAttribute("href") === `#${sectionId}`) {
            link.classList.add("active");
          }
        });
      }
    });
  }

  window.addEventListener("scroll", highlightNavOnScroll, {
    passive: true
  });

  // Minimum appointment date
  const dateInput = document.getElementById("preferred-date");

  if (dateInput) {
    dateInput.setAttribute("min", getTodayDate());
  }

  // Service selection buttons
  const serviceButtons = document.querySelectorAll(".select-service-btn");
  const serviceDropdown = document.getElementById("service-select");
  const appointmentSection = document.getElementById("appointment");

  serviceButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const serviceName = button.getAttribute("data-service");

      if (serviceDropdown && serviceName) {
        serviceDropdown.value = serviceName;
        clearFieldError(serviceDropdown);
      }

      if (appointmentSection) {
        appointmentSection.scrollIntoView({
          behavior: "smooth"
        });
      }
    });
  });

  // ==========================================================================
  // SECTION 2: FIREBASE STATUS AND SETUP MODAL
  // ==========================================================================

  const cloudStatusDot = document.getElementById("cloud-status-dot");
  const cloudStatusText = document.getElementById("cloud-status-text");

  const setupGuideModal = document.getElementById("setup-guide-modal");
  const showSetupBtn = document.getElementById(
    "show-setup-instructions-btn"
  );
  const closeSetupBtn = document.getElementById(
    "close-setup-guide-btn"
  );

  const isConfigured = Boolean(window.fbAuth && window.fbDb);

  if (cloudStatusDot && cloudStatusText) {
    cloudStatusDot.classList.toggle("connected", isConfigured);

    cloudStatusText.textContent = isConfigured
      ? "Firebase Cloud: Connected & Realtime Active"
      : "Firebase not configured — check firebase-config.js";
  }

  if (showSetupBtn && setupGuideModal) {
    showSetupBtn.addEventListener("click", () => {
      setupGuideModal.style.display = "flex";
    });
  }

  if (closeSetupBtn && setupGuideModal) {
    closeSetupBtn.addEventListener("click", () => {
      setupGuideModal.style.display = "none";
    });
  }

  // ==========================================================================
  // SECTION 3: AUTHENTICATION MODAL
  // ==========================================================================

  const authModal = document.getElementById("auth-modal");
  const openAuthBtn = document.getElementById("open-auth-modal-btn");
  const closeAuthBtn = document.getElementById("close-auth-modal-btn");

  const tabSigninBtn = document.getElementById("tab-signin-btn");
  const tabRegisterBtn = document.getElementById("tab-register-btn");

  const signinForm = document.getElementById("signin-form");
  const registerForm = document.getElementById("register-form");

  const signinError = document.getElementById("signin-error");
  const registerError = document.getElementById("register-error");

  const navUserArea = document.getElementById("nav-user-area");

  const bookingAuthBanner = document.getElementById(
    "booking-auth-banner"
  );

  const bookingLoggedUserName = document.getElementById(
    "booking-logged-user-name"
  );

  const bookingLoggedUserEmail = document.getElementById(
    "booking-logged-user-email"
  );

  // Open authentication modal
  if (openAuthBtn && authModal) {
    openAuthBtn.addEventListener("click", () => {
      authModal.style.display = "flex";
    });
  }

  // Close authentication modal
  if (closeAuthBtn && authModal) {
    closeAuthBtn.addEventListener("click", () => {
      authModal.style.display = "none";
    });
  }

  // Switch to sign in tab
  if (
    tabSigninBtn &&
    tabRegisterBtn &&
    signinForm &&
    registerForm
  ) {
    tabSigninBtn.addEventListener("click", () => {
      tabSigninBtn.classList.add("active");
      tabRegisterBtn.classList.remove("active");

      signinForm.style.display = "block";
      registerForm.style.display = "none";

      hideMessage(signinError);
    });

    // Switch to registration tab
    tabRegisterBtn.addEventListener("click", () => {
      tabRegisterBtn.classList.add("active");
      tabSigninBtn.classList.remove("active");

      signinForm.style.display = "none";
      registerForm.style.display = "block";

      hideMessage(registerError);
    });
  }

  // ==========================================================================
  // SECTION 4: SIGN IN
  // ==========================================================================

  if (signinForm) {
    signinForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const email = document.getElementById("signin-email")?.value.trim();
      const password = document.getElementById("signin-password")?.value;

      const submitBtn = document.getElementById("signin-submit-btn");

      if (!window.fbAuth) {
        showMessage(
          signinError,
          "Firebase Authentication is not initialized."
        );
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Signing In...";
      }

      hideMessage(signinError);

      try {
        await window.fbAuth.signInWithEmailAndPassword(
          email,
          password
        );

        if (authModal) authModal.style.display = "none";

        signinForm.reset();
      } catch (error) {
        console.error("Sign in error:", error);

        showMessage(
          signinError,
          error.message || "Sign in failed."
        );
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Sign In";
        }
      }
    });
  }

  // ==========================================================================
  // SECTION 5: PATIENT REGISTRATION
  // ==========================================================================

  if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const name = document.getElementById("register-name")?.value.trim();
      const phone = document.getElementById("register-phone")?.value.trim();
      const email = document.getElementById("register-email")?.value.trim();
      const password = document.getElementById("register-password")?.value;

      const submitBtn = document.getElementById("register-submit-btn");

      if (!window.fbAuth || !window.fbDb) {
        showMessage(
          registerError,
          "Firebase is not initialized. Check firebase-config.js."
        );
        return;
      }

      if (!name || !phone || !email || !password) {
        showMessage(
          registerError,
          "Please fill all required fields."
        );
        return;
      }

      if (password.length < 6) {
        showMessage(
          registerError,
          "Password must contain at least 6 characters."
        );
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Creating Account...";
      }

      hideMessage(registerError);

      try {
        const credential =
          await window.fbAuth.createUserWithEmailAndPassword(
            email,
            password
          );

        const user = credential.user;

        const patientProfile = {
          uid: user.uid,
          id: user.uid,
          email: email,
          full_name: name,
          phone: phone,
          role: "patient",
          createdAt: getFirebaseTimestamp()
        };

        await window.fbDb
          .collection("users")
          .doc(user.uid)
          .set(patientProfile);

        currentSession = { user };
        currentUserProfile = patientProfile;

        updateNavUserUI();
        setupRealtimeSubscriptions();

        if (authModal) authModal.style.display = "none";

        registerForm.reset();

        alert("Patient account created successfully.");
      } catch (error) {
        console.error("Registration error:", error);

        showMessage(
          registerError,
          error.message || "Registration failed."
        );
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Create Account";
        }
      }
    });
  }

  // ==========================================================================
  // SECTION 6: NAVIGATION USER UI
  // ==========================================================================

  function updateNavUserUI() {
    if (!navUserArea) return;

    if (currentSession && currentUserProfile) {
      const displayName =
        currentUserProfile.full_name ||
        currentUserProfile.name ||
        currentSession.user.email;

      navUserArea.innerHTML = `
        <div class="nav-user-profile">
          <span class="nav-user-name">
            Welcome, ${escapeHTML(displayName)}
          </span>

          <button
            type="button"
            id="my-bookings-btn"
            class="btn btn-sm"
          >
            My Bookings
          </button>

          <button
            type="button"
            id="signout-btn"
            class="btn btn-sm"
          >
            Sign Out
          </button>
        </div>
      `;

      document
        .getElementById("my-bookings-btn")
        ?.addEventListener("click", openPatientBookings);

      document
        .getElementById("signout-btn")
        ?.addEventListener("click", signOutUser);

    } else {
      navUserArea.innerHTML = `
        <button
          type="button"
          id="open-auth-modal-btn"
          class="btn btn-primary"
        >
          Sign In / Register
        </button>
      `;

      document
        .getElementById("open-auth-modal-btn")
        ?.addEventListener("click", () => {
          if (authModal) authModal.style.display = "flex";
        });
    }
  }

  // ==========================================================================
  // SECTION 7: SIGN OUT
  // ==========================================================================

  async function signOutUser() {
    if (!window.fbAuth) return;

    try {
      stopRealtimeListeners();

      await window.fbAuth.signOut();

      currentSession = null;
      currentUserProfile = null;
      loadedDoctorAppointments = [];

      updateNavUserUI();

      alert("You have been signed out.");
    } catch (error) {
      console.error("Sign out error:", error);
      alert("Sign out failed: " + error.message);
    }
  }

  // ==========================================================================
  // SECTION 8: FIREBASE AUTH STATE
  // ==========================================================================

  if (window.fbAuth) {
    window.fbAuth.onAuthStateChanged(async (user) => {
      stopRealtimeListeners();

      if (user) {
        currentSession = { user };

        try {
          const profileSnapshot = await window.fbDb
            .collection("users")
            .doc(user.uid)
            .get();

          if (profileSnapshot.exists) {
            currentUserProfile = profileSnapshot.data();
          } else {
            currentUserProfile = {
              uid: user.uid,
              email: user.email,
              full_name: user.displayName || "User",
              role: "patient"
            };
          }

          updateNavUserUI();
          updateBookingAuthUI();

          setupRealtimeSubscriptions();
          loadApprovedDoctors();

        } catch (error) {
          console.error("Profile loading error:", error);

          currentUserProfile = {
            uid: user.uid,
            email: user.email,
            role: "patient"
          };
             updateNavUserUI();
          updateBookingAuthUI(); 
          loadApprovedDoctors();
         
        }

      } else {
        currentSession = null;
        currentUserProfile = null;

        updateNavUserUI();
        updateBookingAuthUI();
      }
    });
  }

  function updateBookingAuthUI() {
    if (bookingAuthBanner) {
      bookingAuthBanner.style.display =
        currentSession ? "none" : "block";
    }

    if (bookingLoggedUserName) {
      bookingLoggedUserName.textContent =
        currentUserProfile?.full_name || "";
    }

    if (bookingLoggedUserEmail) {
      bookingLoggedUserEmail.textContent =
        currentSession?.user?.email || "";
    }
  }

  // ==========================================================================
  // SECTION 9: LOAD APPROVED DOCTORS
  // ==========================================================================

  // =========================================================
  // SECTION 9: LOAD APPROVED DOCTORS - FIXED
  // =========================================================

window.fbAuth.onAuthStateChanged((user) => {

  if (user) {

    console.log("Patient authenticated:", user.uid);

    loadApprovedDoctors();

  } else {

    console.log("Please login to continue.");

    if (doctorSelect) {
      doctorSelect.innerHTML =
        '<option value="">Please login first</option>';
    }

  }

});

  // ==========================================================================
  // SECTION 10: APPOINTMENT FORM VALIDATION
  // ==========================================================================

  const appointmentForm = document.getElementById("appointment-form");

  function validateAppointmentForm() {
    if (!appointmentForm) return false;

    const requiredFields = [
      "patient-name",
      "patient-phone",
      "doctor-select",
      "service-select",
      "preferred-date",
      "preferred-time"
    ];

    let valid = true;

    requiredFields.forEach((fieldId) => {
      const field = document.getElementById(fieldId);

      if (!field || !field.value.trim()) {
        valid = false;

        if (field) {
          field.classList.add("error");
        }
      } else {
        clearFieldError(field);
      }
    });

    const selectedDate = dateInput?.value;

    if (selectedDate && selectedDate < getTodayDate()) {
      valid = false;

      showMessage(
        document.getElementById("appointment-error"),
        "Please select today or a future date."
      );
    }

    return valid;
  }

  // ==========================================================================
  // SECTION 11: BOOK APPOINTMENT
  // ==========================================================================

  const appointmentError = document.getElementById(
    "appointment-error"
  );

  const appointmentSuccess = document.getElementById(
    "appointment-success"
  );

  const summaryStatus = document.getElementById("summary-status");

  if (appointmentForm) {
    appointmentForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      hideMessage(appointmentError);
      hideMessage(appointmentSuccess);

      if (!currentSession || !currentUserProfile) {
        showMessage(
          appointmentError,
          "Please sign in before booking an appointment."
        );

        if (authModal) authModal.style.display = "flex";
        return;
      }

      if (!window.fbDb) {
        showMessage(
          appointmentError,
          "Firebase database is not connected."
        );
        return;
      }

      if (!validateAppointmentForm()) {
        showMessage(
          appointmentError,
          "Please complete all required fields correctly."
        );
        return;
      }

      const submitBtn = appointmentForm.querySelector(
        'button[type="submit"]'
      );

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Booking...";
      }

      try {
        const patientName =
          document.getElementById("patient-name").value.trim();

        const patientPhone =
          document.getElementById("patient-phone").value.trim();

        const doctorId = doctorSelect.value;

        const selectedDoctor = availableDoctors.find(
          (doctor) => doctor.id === doctorId
        );

        if (!selectedDoctor) {
          throw new Error("Please select an approved doctor.");
        }

        const appointmentData = {
          patientId: currentSession.user.uid,
          patientName: patientName,
          patientPhone: patientPhone,
          patientEmail: currentSession.user.email || "",

          doctorId: doctorId,
          doctorName:
            selectedDoctor.full_name ||
            selectedDoctor.name ||
            "Doctor",

          serviceName: serviceDropdown?.value || "Consultation",
          treatment: serviceDropdown?.value || "Consultation",

          appointmentDate: dateInput.value,

          appointmentTime:
            document.getElementById("preferred-time").value,

          patientNotes:
            document.getElementById("patient-notes")?.value.trim() || "",

          status: "pending",
          createdAt: getFirebaseTimestamp()
        };

        const appointmentRef = await window.fbDb
          .collection("appointments")
          .add(appointmentData);

        window.lastBookedAppointmentId = appointmentRef.id;

        subscribeToSingleAppointment(appointmentRef.id);

        showMessage(
          appointmentSuccess,
          "Appointment booked successfully! Your booking is pending confirmation.",
          "success"
        );

        if (summaryStatus) {
          summaryStatus.textContent = "PENDING";
          summaryStatus.className = "status-badge status-pending";
        }

        appointmentForm.reset();

        if (dateInput) {
          dateInput.setAttribute("min", getTodayDate());
        }

        alert(
          "Appointment booked successfully! Booking ID: " +
          appointmentRef.id
        );

      } catch (error) {
        console.error("Appointment booking error:", error);

        showMessage(
          appointmentError,
          "Booking failed: " + error.message
        );

      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Book Appointment";
        }
      }
    });
  }

  // ==========================================================================
  // SECTION 12: DOCTOR DASHBOARD ELEMENTS
  // ==========================================================================

  const doctorAppointmentsContainer = document.getElementById(
    "doctor-appointments-container"
  );

  const doctorTotalCount = document.getElementById(
    "doctor-total-appointments"
  );

  const doctorPendingCount = document.getElementById(
    "doctor-pending-appointments"
  );

  const doctorConfirmedCount = document.getElementById(
    "doctor-confirmed-appointments"
  );

  const doctorCompletedCount = document.getElementById(
    "doctor-completed-appointments"
  );

  // ==========================================================================
  // SECTION 13: DOCTOR DASHBOARD METRICS
  // ==========================================================================

  function updateDoctorMetrics() {
    if (doctorTotalCount) {
      doctorTotalCount.textContent =
        loadedDoctorAppointments.length;
    }

    if (doctorPendingCount) {
      doctorPendingCount.textContent =
        loadedDoctorAppointments.filter(
          (appointment) => appointment.status === "pending"
        ).length;
    }

    if (doctorConfirmedCount) {
      doctorConfirmedCount.textContent =
        loadedDoctorAppointments.filter(
          (appointment) => appointment.status === "confirmed"
        ).length;
    }

    if (doctorCompletedCount) {
      doctorCompletedCount.textContent =
        loadedDoctorAppointments.filter(
          (appointment) => appointment.status === "completed"
        ).length;
    }
  }

  // ==========================================================================
  // SECTION 14: RENDER DOCTOR APPOINTMENTS
  // ==========================================================================

  function renderDoctorAppointmentsList() {
    if (!doctorAppointmentsContainer) return;

    doctorAppointmentsContainer.innerHTML = "";

    if (loadedDoctorAppointments.length === 0) {
      doctorAppointmentsContainer.innerHTML = `
        <div class="empty-state">
          <p>No appointments found.</p>
        </div>
      `;
      return;
    }

    const sortedAppointments = [...loadedDoctorAppointments].sort(
      (a, b) => {
        const dateA = a.appointmentDate || "";
        const dateB = b.appointmentDate || "";

        return dateA.localeCompare(dateB);
      }
    );

    sortedAppointments.forEach((apt) => {
      const card = document.createElement("div");

      card.className = "appointment-card";
      card.id = `doctor-apt-${apt.id}`;

      const patientName =
        apt.patientName ||
        apt.patient_name ||
        "Patient";

      const patientPhone =
        apt.patientPhone ||
        apt.patient?.phone ||
        apt.patient_phone ||
        "Not specified";

      const patientNotes =
        apt.patientNotes ||
        apt.patient_notes ||
        "";

      let statusBadgeClass = "status-pending";

      if (apt.status === "confirmed") {
        statusBadgeClass = "status-confirmed";
      }

      if (apt.status === "rejected") {
        statusBadgeClass = "status-rejected";
      }

      if (apt.status === "completed") {
        statusBadgeClass = "status-completed";
      }

      if (apt.status === "cancelled") {
        statusBadgeClass = "status-cancelled";
      }

      card.innerHTML = `
        <div class="appointment-card-header">

          <span class="appointment-patient-name">
            👤 ${escapeHTML(patientName)}
          </span>

          <span class="status-badge ${statusBadgeClass}">
            ${escapeHTML(apt.status || "pending")}
          </span>

        </div>

        <div class="appointment-details-grid">

          <div>
            <span class="detail-label">Service</span>
            <span class="detail-val">
              ${escapeHTML(
                apt.serviceName ||
                apt.service_name ||
                apt.treatment ||
                "Consultation"
              )}
            </span>
          </div>

          <div>
            <span class="detail-label">Date & Time</span>
            <span class="detail-val">
              ${escapeHTML(
                apt.appointmentDate ||
                apt.appointment_date ||
                ""
              )}
              @
              ${escapeHTML(
                apt.appointmentTime ||
                apt.appointment_time ||
                ""
              )}
            </span>
          </div>

          <div>
            <span class="detail-label">Contact Phone</span>
            <span class="detail-val">
              ${escapeHTML(patientPhone)}
            </span>
          </div>

        </div>

        ${
          patientNotes
            ? `
              <div class="appointment-notes-box">
                <strong>Patient Note:</strong>
                ${escapeHTML(patientNotes)}
              </div>
            `
            : ""
        }

        <div class="appointment-actions">

          ${
            apt.status === "pending"
              ? `
                <button
                  class="btn btn-sm btn-action-confirm"
                  onclick="window.doctorUpdateStatus('${apt.id}', 'confirmed')"
                >
                  ✓ Confirm Booking
                </button>

                <button
                  class="btn btn-sm btn-action-reject"
                  onclick="window.doctorUpdateStatus('${apt.id}', 'rejected')"
                >
                  ✕ Reject
                </button>
              `
              : ""
          }

          ${
            apt.status === "confirmed"
              ? `
                <button
                  class="btn btn-sm btn-action-complete"
                  onclick="window.doctorUpdateStatus('${apt.id}', 'completed')"
                >
                  ✓ Mark Treatment Completed
                </button>
              `
              : ""
          }

        </div>
      `;

      doctorAppointmentsContainer.appendChild(card);
    });
  }

  // ==========================================================================
  // SECTION 15: DOCTOR UPDATE APPOINTMENT STATUS
  // ==========================================================================

  window.doctorUpdateStatus = async function (
    appointmentId,
    newStatus
  ) {
    if (!window.fbDb || !currentSession) {
      alert("Please sign in first.");
      return;
    }

    const allowedStatuses = [
      "confirmed",
      "rejected",
      "completed"
    ];

    if (!allowedStatuses.includes(newStatus)) {
      alert("Invalid appointment status.");
      return;
    }

    if (currentUserProfile?.role !== "doctor") {
      alert("Only an authorized doctor can update appointment status.");
      return;
    }

    try {
      const appointmentRef = window.fbDb
        .collection("appointments")
        .doc(appointmentId);

      const snapshot = await appointmentRef.get();

      if (!snapshot.exists) {
        throw new Error("Appointment not found.");
      }

      const appointment = snapshot.data();

      if (appointment.doctorId !== currentSession.user.uid) {
        throw new Error(
          "You are not authorized to update this appointment."
        );
      }

      await appointmentRef.update({
        status: newStatus,
        updatedAt: getFirebaseTimestamp()
      });

      alert("Appointment status updated to " + newStatus + ".");

    } catch (error) {
      console.error("Appointment update failed:", error);

      alert(
        "Could not update appointment: " + error.message
      );
    }
  };

  // ==========================================================================
  // SECTION 16: PATIENT MY BOOKINGS
  // ==========================================================================

  const patientBookingsModal = document.getElementById(
    "patient-bookings-modal"
  );

  const closePatientBookingsBtn = document.getElementById(
    "close-patient-bookings-btn"
  );

  const patientBookingsContainer = document.getElementById(
    "patient-bookings-container"
  );

  function openPatientBookings() {
    if (!patientBookingsModal) return;

    patientBookingsModal.style.display = "flex";

    fetchPatientBookings();
  }

  if (closePatientBookingsBtn && patientBookingsModal) {
    closePatientBookingsBtn.addEventListener("click", () => {
      patientBookingsModal.style.display = "none";
    });
  }

  // ==========================================================================
  // SECTION 17: FETCH PATIENT BOOKINGS
  // ==========================================================================

  async function fetchPatientBookings() {
    if (!patientBookingsContainer) return;

    patientBookingsContainer.innerHTML = `
      <div class="empty-state">
        <p>Loading your bookings...</p>
      </div>
    `;

    if (!window.fbDb || !currentSession) {
      patientBookingsContainer.innerHTML = `
        <div class="empty-state">
          <p>Please sign in to view your bookings.</p>
        </div>
      `;
      return;
    }

    try {
      const snapshot = await window.fbDb
        .collection("appointments")
        .where(
          "patientId",
          "==",
          currentSession.user.uid
        )
        .get();

      const bookings = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data()
      }));

      bookings.sort((a, b) =>
        (b.appointmentDate || "").localeCompare(
          a.appointmentDate || ""
        )
      );

      if (bookings.length === 0) {
        patientBookingsContainer.innerHTML = `
          <div class="empty-state">
            <p>You have no appointments booked yet.</p>
          </div>
        `;
        return;
      }

      patientBookingsContainer.innerHTML = "";

      bookings.forEach((apt) => {
        const card = document.createElement("div");

        card.className = "patient-booking-card";
        card.id = `patient-apt-${apt.id}`;

        const status = apt.status || "pending";
        const badgeClass = `status-${status}`;

        const service =
          apt.serviceName ||
          apt.service_name ||
          apt.treatment ||
          "Consultation";

        const date =
          apt.appointmentDate ||
          apt.appointment_date ||
          "";

        const time =
          apt.appointmentTime ||
          apt.appointment_time ||
          "";

        card.innerHTML = `
          <div class="appointment-card-header">

            <strong>
              ${escapeHTML(service)}
            </strong>

            <span
              class="status-badge ${badgeClass}"
              id="badge-patient-${apt.id}"
            >
              ${escapeHTML(status)}
            </span>

          </div>

          <div class="appointment-details-grid">

            <div>
              <span class="detail-label">Date & Time</span>

              <span class="detail-val">
                ${escapeHTML(date)} @ ${escapeHTML(time)}
              </span>
            </div>

            <div>
              <span class="detail-label">Booking Reference</span>

              <span class="detail-val">
                #${escapeHTML(apt.id.substring(0, 8))}
              </span>
            </div>

            <div>
              <span class="detail-label">Doctor</span>

              <span class="detail-val">
                ${escapeHTML(apt.doctorName || "Doctor")}
              </span>
            </div>

          </div>

          ${
            status === "pending"
              ? `
                <div class="appointment-actions">

                  <button
                    class="btn btn-sm btn-action-reject"
                    onclick="window.patientCancelBooking('${apt.id}')"
                  >
                    Cancel Appointment
                  </button>

                </div>
              `
              : ""
          }
        `;

        patientBookingsContainer.appendChild(card);
      });

    } catch (error) {
      console.error("Could not fetch patient bookings:", error);

      patientBookingsContainer.innerHTML = `
        <div class="empty-state">
          <p>
            Could not load bookings:
            ${escapeHTML(error.message)}
          </p>
        </div>
      `;
    }
  }

  // ==========================================================================
  // SECTION 18: PATIENT CANCEL BOOKING
  // ==========================================================================

  window.patientCancelBooking = async function (appointmentId) {
    if (!confirm("Are you sure you want to cancel this appointment?")) {
      return;
    }

    if (!window.fbDb || !currentSession) {
      alert("Please sign in to cancel an appointment.");
      return;
    }

    try {
      const appointmentRef = window.fbDb
        .collection("appointments")
        .doc(appointmentId);

      const snapshot = await appointmentRef.get();

      if (!snapshot.exists) {
        throw new Error("Appointment not found.");
      }

      const appointment = snapshot.data();

      if (
        appointment.patientId !== currentSession.user.uid
      ) {
        throw new Error(
          "You are not authorized to cancel this appointment."
        );
      }

      if (appointment.status !== "pending") {
        throw new Error(
          "Only pending appointments can be cancelled."
        );
      }

      await appointmentRef.update({
        status: "cancelled",
        updatedAt: getFirebaseTimestamp()
      });

      alert("Appointment cancelled successfully.");

      fetchPatientBookings();

    } catch (error) {
      console.error("Cancellation error:", error);

      alert(
        "Could not cancel appointment: " + error.message
      );
    }
  };

  // ==========================================================================
  // SECTION 19: FIRESTORE REALTIME SUBSCRIPTIONS
  // ==========================================================================

  function setupRealtimeSubscriptions() {
    stopRealtimeListeners();

    if (
      !window.fbDb ||
      !currentSession ||
      !currentUserProfile
    ) {
      return;
    }

    const uid = currentSession.user.uid;

    const role = currentUserProfile.role;

    let query = window.fbDb.collection("appointments");

    if (role === "doctor") {
      query = query.where("doctorId", "==", uid);
    } else if (role === "patient") {
      query = query.where("patientId", "==", uid);
    } else {
      // Admin dashboard should use its own admin query/listener.
      return;
    }

    const unsubscribe = query.onSnapshot(
      (snapshot) => {
        const records = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data()
        }));

        if (role === "doctor") {
          loadedDoctorAppointments = records;

          updateDoctorMetrics();
          renderDoctorAppointmentsList();

        } else if (role === "patient") {
          records.forEach((apt) => {
            const badge = document.getElementById(
              `badge-patient-${apt.id}`
            );

            if (badge) {
              badge.textContent = apt.status || "pending";

              badge.className =
                `status-badge status-${apt.status || "pending"}`;
            }

            if (
              summaryStatus &&
              apt.id === window.lastBookedAppointmentId
            ) {
              summaryStatus.textContent =
                formatStatus(apt.status);

              summaryStatus.className =
                `status-badge status-${apt.status || "pending"}`;
            }
          });

          if (
            patientBookingsModal &&
            patientBookingsModal.style.display === "flex"
          ) {
            fetchPatientBookings();
          }
        }
      },
      (error) => {
        console.error(
          "Firestore realtime listener error:",
          error
        );
      }
    );

    activeRealtimeUnsubscribers.push(unsubscribe);
  }

  // ==========================================================================
  // SECTION 20: SINGLE APPOINTMENT REALTIME STATUS
  // ==========================================================================

  function subscribeToSingleAppointment(appointmentId) {
    if (!window.fbDb || !appointmentId) return;

    window.lastBookedAppointmentId = appointmentId;

    const unsubscribe = window.fbDb
      .collection("appointments")
      .doc(appointmentId)
      .onSnapshot(
        (snapshot) => {
          if (!snapshot.exists) return;

          const appointment = snapshot.data();

          if (summaryStatus) {
            summaryStatus.textContent =
              formatStatus(appointment.status);

            summaryStatus.className =
              `status-badge status-${appointment.status || "pending"}`;
          }
        },
        (error) => {
          console.error(
            "Appointment status listener error:",
            error
          );
        }
      );

    activeRealtimeUnsubscribers.push(unsubscribe);
  }

  // ==========================================================================
  // SECTION 21: INITIAL PAGE SETUP
  // ==========================================================================

  updateNavUserUI();
updateBookingAuthUI();

setupRealtimeSubscriptions();

// Load doctors even if patient profile loading has issues
loadApprovedDoctors();  

}); 
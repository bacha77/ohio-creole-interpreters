document.addEventListener('DOMContentLoaded', () => {
    // -- FIREBASE AUTHENTICATION --
    const loginOverlay = document.getElementById('login-overlay');
    const loginForm = document.getElementById('login-form');
    const loginError = document.getElementById('login-error');
    const btnLogout = document.getElementById('btn-logout');

    // Wait slightly to ensure module loaded
    setTimeout(() => {
        if (window.firebaseAuth) {
            const { auth, loginUser, logoutUser, onAuthStateChanged } = window.firebaseAuth;

            const dashboardContainer = document.getElementById('dashboard-container');

            onAuthStateChanged(auth, (user) => {
                if (user) {
                    loginOverlay.classList.add('hidden');
                    if (dashboardContainer) dashboardContainer.style.display = 'flex';
                } else {
                    loginOverlay.classList.remove('hidden');
                    if (dashboardContainer) dashboardContainer.style.display = 'none';
                }
            });

            if (loginForm) {
                loginForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const email = document.getElementById('login-email').value;
                    const password = document.getElementById('login-password').value;
                    
                    try {
                        loginError.style.display = 'none';
                        await loginUser(email, password);
                    } catch (error) {
                        loginError.textContent = "Invalid email or password.";
                        loginError.style.display = 'block';
                    }
                });
            }

            if (btnLogout) {
                btnLogout.addEventListener('click', async () => {
                    await logoutUser();
                });
            }

            // -- FIRESTORE DATABASE LOGIC --
            const { db, collection, addDoc, getDocs, updateDoc, deleteDoc, doc } = window.firebaseDb;

            let allInterpreters = [];
            let allJobs = [];
            let allApplications = [];

            const certLabelMap = {
                medical_cchi: 'Medical (CCHI)',
                legal_court: 'Court Certified',
                bridging_the_gap: 'Fluent (Tested)',
                uncertified_fluent: 'Fluent (In Training)'
            };

            const updateMetrics = () => {
                const totalEl = document.getElementById('metric-jobs-total');
                const unassignedEl = document.getElementById('metric-jobs-unassigned');
                const hoursEl = document.getElementById('metric-billed-hours');

                const totalJobs = allJobs.length;
                const unassigned = allJobs.filter(j => j.status === 'Pending').length;
                const totalHours = allJobs.reduce((sum, j) => sum + (parseFloat(j.billedHours) || 0), 0);

                if (totalEl) totalEl.textContent = totalJobs;
                if (unassignedEl) unassignedEl.textContent = unassigned;
                if (hoursEl) hoursEl.textContent = Number.isInteger(totalHours) ? totalHours : totalHours.toFixed(1);
            };

            // Load Interpreters
            const loadInterpreters = async () => {
                const rosterTbody = document.getElementById('roster-tbody');
                
                try {
                    const querySnapshot = await getDocs(collection(db, "interpreters"));
                    allInterpreters = [];
                    if (rosterTbody) rosterTbody.innerHTML = ''; // Clear table
                    
                    querySnapshot.forEach((docSnap) => {
                        const data = docSnap.data();
                        data.id = docSnap.id;
                        allInterpreters.push(data);
                        
                        if (rosterTbody) {
                            const tr = document.createElement('tr');
                            tr.dataset.id = docSnap.id;
                            let statusClass = data.status === 'Active' ? 'badge-success' : (data.status === 'Inactive' ? 'badge-danger' : 'badge-warning');

                            tr.innerHTML = `
                                <td><strong>${data.name}</strong></td>
                                <td>${data.phone}</td>
                                <td>${data.location}</td>
                                <td>${data.certification}</td>
                                <td><span class="${statusClass}">${data.status || 'Active'}</span></td>
                                <td>
                                    <div class="action-group">
                                        <button type="button" class="btn-icon btn-edit-interpreter" title="Edit interpreter"><i class="fa-solid fa-pen"></i></button>
                                        <button type="button" class="btn-icon danger btn-delete-interpreter" title="Delete interpreter"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </td>
                            `;
                            rosterTbody.appendChild(tr);
                        }
                    });
                    if (rosterTbody && allInterpreters.length === 0) {
                        rosterTbody.innerHTML = '<tr><td colspan="6" class="empty-state-cell">No interpreters on your roster yet. Click <strong>Add Interpreter</strong> to add one.</td></tr>';
                    }

                    // Keep the New Dispatch Request modal roster dropdown in sync
                    populateRequestRosterDropdown();
                } catch (error) {
                    console.error("Error fetching interpreters:", error);
                }
            };

            const populateRequestRosterDropdown = () => {
                const reqAssigned = document.getElementById('req-assigned');
                if (!reqAssigned) return;
                const previousValue = reqAssigned.value;
                reqAssigned.innerHTML = '<option value="">Unassigned (Pending)</option>';
                allInterpreters.forEach(int => {
                    const opt = document.createElement('option');
                    opt.value = int.name;
                    const meta = [int.location, int.certification].filter(Boolean).join(' · ');
                    opt.textContent = meta ? `${int.name} (${meta})` : int.name;
                    reqAssigned.appendChild(opt);
                });
                if (previousValue && allInterpreters.some(i => i.name === previousValue)) {
                    reqAssigned.value = previousValue;
                }
            };

            const loadJobs = async () => {
                const scheduleTbody = document.getElementById('schedule-tbody');
                const bookkeepingTbody = document.getElementById('bookkeeping-tbody');
                
                try {
                    const querySnapshot = await getDocs(collection(db, "jobs"));
                    allJobs = [];
                    if (scheduleTbody) scheduleTbody.innerHTML = '';
                    if (bookkeepingTbody) bookkeepingTbody.innerHTML = '';
                    
                    querySnapshot.forEach((docSnap) => {
                        const data = docSnap.data();
                        const id = docSnap.id;
                        allJobs.push({ id, ...data });
                        
                        // Populate Schedule
                        if (scheduleTbody) {
                            const tr = document.createElement('tr');
                            tr.dataset.id = id;
                            let statusHtml = data.status === 'Pending' ? `<span class="status badge-warning">Pending</span>` : `<span class="status badge-success">${data.status}</span>`;
                            
                            let actionHtml = '';
                            let assignedHtml = '';
                            
                            if (data.status === 'Pending') {
                                let options = `<option value="" disabled selected>Assign Contractor...</option>`;
                                allInterpreters.forEach(int => {
                                    options += `<option value="${int.name}">${int.name}</option>`;
                                });
                                assignedHtml = `<select class="assign-dropdown" style="width:100%;">${options}</select>`;
                                actionHtml = `<button class="btn-primary btn-save-job" style="padding: 0.25rem 0.75rem; font-size: 0.8rem;">Save</button>`;
                            } else {
                                assignedHtml = `<strong>${data.assignedTo}</strong>`;
                                actionHtml = `<button type="button" class="btn-icon btn-reassign-job" title="Reassign interpreter"><i class="fa-solid fa-pen"></i></button>`;
                            }

                            tr.innerHTML = `
                                <td>
                                    <strong>${data.date} at ${data.time}</strong>
                                </td>
                                <td>${data.facilityName}<br><span style="color:var(--text-muted); font-size:0.8rem;">${data.contactName}</span></td>
                                <td style="text-transform: capitalize;">${data.sector}</td>
                                <td>${statusHtml}</td>
                                <td>${assignedHtml}</td>
                                <td>${actionHtml}</td>
                            `;
                            scheduleTbody.appendChild(tr);
                        }

                        // Populate Bookkeeping
                        if (bookkeepingTbody && (data.status === 'Dispatched' || data.status === 'Paid')) {
                            const tr = document.createElement('tr');
                            tr.dataset.id = id;
                            let statusHtml = data.status === 'Dispatched' ? `<span class="status badge-warning">Unpaid</span>` : `<span class="status badge-success">Paid</span>`;
                            let actionHtml = data.status === 'Dispatched' ? `<button class="btn-primary btn-mark-paid" style="padding: 0.25rem 0.75rem; font-size: 0.8rem;">Mark Paid</button>` : `<button class="btn-icon"><i class="fa-solid fa-file-invoice"></i></button>`;
                            
                            const hours = data.billedHours || 0;
                            const rate = data.hourlyRate || 50;
                            const total = (hours * rate).toFixed(2);
                            
                            const rateOptions = [30,35,40,45,50,55,60,65,70,75,80,85,90,95,100,150].map(r => 
                                `<option value="${r}" ${r == rate ? 'selected' : ''}>$${r} / hr</option>`
                            ).join('');

                            tr.innerHTML = `
                                <td><strong>${data.assignedTo}</strong><br><span style="color:var(--text-muted); font-size:0.8rem;">${data.facilityName}</span></td>
                                <td>1</td>
                                <td><input type="number" step="0.5" class="assign-dropdown input-hours" style="width: 70px;" value="${hours}"></td>
                                <td>
                                    <select class="assign-dropdown select-rate" style="width:100px;">
                                        ${rateOptions}
                                    </select>
                                </td>
                                <td><strong class="payout-cell" style="color:var(--success); font-size:1.1rem;">$${total}</strong></td>
                                <td>${statusHtml}</td>
                                <td>${actionHtml}</td>
                            `;
                            bookkeepingTbody.appendChild(tr);
                        }
                    });
                    updateMetrics();
                } catch (error) {
                    console.error("Error fetching jobs:", error);
                }
            };

            // Expose reload hook for event delegation outside setTimeout
            window.reloadDashboardJobs = loadJobs;
            window.getDashboardJobs = () => allJobs;
            window.getDashboardInterpreters = () => allInterpreters;
            window.updateDashboardMetrics = updateMetrics;

            // Load Applications
            const loadApplications = async () => {
                const appsTbody = document.getElementById('applications-tbody');
                if (!appsTbody) return;

                try {
                    const querySnapshot = await getDocs(collection(db, "applications"));
                    allApplications = [];
                    appsTbody.innerHTML = '';

                    querySnapshot.forEach((docSnap) => {
                        const data = docSnap.data();
                        allApplications.push({ id: docSnap.id, ...data });
                    });

                    if (allApplications.length === 0) {
                        appsTbody.innerHTML = '<tr><td colspan="6" class="empty-state-cell">No applications submitted yet. Applicants from <strong>careers.html</strong> will appear here.</td></tr>';
                        return;
                    }

                    // Sort newest first
                    allApplications.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

                    allApplications.forEach((app) => {
                        const tr = document.createElement('tr');
                        tr.dataset.id = app.id;
                        const certLabel = certLabelMap[app.certification] || app.certification || 'Not specified';
                        const status = app.status || 'Pending Review';
                        const statusClass = status === 'Approved' ? 'badge-success' : (status === 'Declined' ? 'badge-danger' : 'badge-warning');
                        const linkHtml = app.linkedin
                            ? `<a href="${app.linkedin}" target="_blank" rel="noopener" style="color: var(--terracotta); font-weight: 600; text-decoration: none;">View Link <i class="fa-solid fa-arrow-up-right-from-square" style="font-size: 0.72rem;"></i></a>`
                            : '<span style="color: var(--ink-300);">—</span>';

                        let actionHtml = '';
                        if (status === 'Pending Review') {
                            actionHtml = `
                                <div class="action-group">
                                    <button type="button" class="btn-primary btn-sm btn-approve-app">Approve</button>
                                    <button type="button" class="btn-secondary-sm btn-decline-app">Decline</button>
                                    <button type="button" class="btn-icon danger btn-delete-app" title="Delete application"><i class="fa-solid fa-trash"></i></button>
                                </div>
                            `;
                        } else {
                            actionHtml = `
                                <div class="action-group">
                                    <button type="button" class="btn-icon danger btn-delete-app" title="Delete application"><i class="fa-solid fa-trash"></i></button>
                                </div>
                            `;
                        }

                        tr.innerHTML = `
                            <td><strong>${app.fullName || 'Unnamed'}</strong><br><span style="color: var(--ink-500); font-size: 0.82rem;">${app.email || ''}${app.phone ? ' · ' + app.phone : ''}</span></td>
                            <td>${app.city || '—'}</td>
                            <td>${certLabel}</td>
                            <td>${linkHtml}</td>
                            <td><span class="${statusClass}">${status}</span></td>
                            <td>${actionHtml}</td>
                        `;
                        appsTbody.appendChild(tr);
                    });
                } catch (error) {
                    console.error("Error fetching applications:", error);
                    appsTbody.innerHTML = '<tr><td colspan="6" class="empty-state-cell">Unable to load applications. Check Firestore rules.</td></tr>';
                }
            };

            // Call load immediately if on dashboard
            loadInterpreters().then(loadJobs);
            loadApplications();

            const btnRefreshApps = document.getElementById('btn-refresh-applications');
            if (btnRefreshApps) {
                btnRefreshApps.addEventListener('click', () => loadApplications());
            }

            // Handle Add / Edit Interpreter Modal
            const btnAddInterpreter = document.getElementById('btn-add-interpreter');
            const addInterpreterOverlay = document.getElementById('add-interpreter-overlay');
            const closeInterpreterModal = document.getElementById('close-interpreter-modal');
            const addInterpreterForm = document.getElementById('add-interpreter-form');
            const interpreterModalTitle = document.getElementById('interpreter-modal-title');
            const intEditIdInput = document.getElementById('int-edit-id');
            const intStatusInput = document.getElementById('int-status');
            const intSubmitBtn = document.getElementById('int-submit-btn');

            const openAddInterpreterModal = () => {
                if (addInterpreterForm) addInterpreterForm.reset();
                if (intEditIdInput) intEditIdInput.value = '';
                if (intStatusInput) intStatusInput.value = 'Active';
                if (interpreterModalTitle) interpreterModalTitle.textContent = 'Add New Interpreter';
                if (intSubmitBtn) intSubmitBtn.textContent = 'Save Interpreter';
                if (addInterpreterOverlay) addInterpreterOverlay.classList.remove('hidden');
            };

            if (btnAddInterpreter) {
                btnAddInterpreter.addEventListener('click', openAddInterpreterModal);
            }

            if (closeInterpreterModal) {
                closeInterpreterModal.addEventListener('click', () => {
                    addInterpreterOverlay.classList.add('hidden');
                });
            }

            // Roster Edit & Delete delegation
            const rosterTbodyEl = document.getElementById('roster-tbody');
            if (rosterTbodyEl) {
                rosterTbodyEl.addEventListener('click', async (e) => {
                    const editBtn = e.target.closest('.btn-edit-interpreter');
                    const deleteBtn = e.target.closest('.btn-delete-interpreter');
                    const row = e.target.closest('tr');
                    const id = row?.dataset.id;
                    if (!id) return;

                    if (editBtn) {
                        const interp = allInterpreters.find(i => i.id === id);
                        if (!interp) return;
                        if (intEditIdInput) intEditIdInput.value = interp.id;
                        document.getElementById('int-name').value = interp.name || '';
                        document.getElementById('int-phone').value = interp.phone || '';
                        document.getElementById('int-location').value = interp.location || '';
                        document.getElementById('int-cert').value = interp.certification || 'Fluent (In Training)';
                        if (intStatusInput) intStatusInput.value = interp.status || 'Active';
                        if (interpreterModalTitle) interpreterModalTitle.textContent = 'Edit Interpreter';
                        if (intSubmitBtn) intSubmitBtn.textContent = 'Update Interpreter';
                        addInterpreterOverlay.classList.remove('hidden');
                    }

                    if (deleteBtn) {
                        const interp = allInterpreters.find(i => i.id === id);
                        const name = interp?.name || 'this interpreter';
                        if (!confirm(`Remove ${name} from your interpreter roster?`)) return;
                        try {
                            await deleteDoc(doc(db, "interpreters", id));
                            await loadInterpreters();
                        } catch (error) {
                            console.error("Error deleting interpreter:", error);
                            alert(`Failed to delete interpreter: ${error.message || 'Check Firestore rules.'}`);
                        }
                    }
                });
            }

            // Applications Approve / Decline / Delete delegation
            const appsTbodyEl = document.getElementById('applications-tbody');
            if (appsTbodyEl) {
                appsTbodyEl.addEventListener('click', async (e) => {
                    const approveBtn = e.target.closest('.btn-approve-app');
                    const declineBtn = e.target.closest('.btn-decline-app');
                    const deleteBtn = e.target.closest('.btn-delete-app');
                    const row = e.target.closest('tr');
                    const id = row?.dataset.id;
                    if (!id) return;

                    const app = allApplications.find(a => a.id === id);
                    if (!app) return;

                    if (approveBtn) {
                        approveBtn.disabled = true;
                        approveBtn.textContent = 'Approving...';
                        try {
                            await addDoc(collection(db, "interpreters"), {
                                name: app.fullName || 'Unnamed',
                                phone: app.phone || '',
                                email: app.email || '',
                                location: app.city || '',
                                certification: certLabelMap[app.certification] || app.certification || 'Fluent (In Training)',
                                status: 'Onboarding',
                                createdAt: new Date().toISOString()
                            });
                            await updateDoc(doc(db, "applications", id), { status: 'Approved' });
                            await Promise.all([loadInterpreters(), loadApplications()]);
                        } catch (error) {
                            console.error("Error approving application:", error);
                            alert(`Failed to approve applicant: ${error.message || 'Check Firestore rules.'}`);
                            approveBtn.disabled = false;
                            approveBtn.textContent = 'Approve';
                        }
                    }

                    if (declineBtn) {
                        declineBtn.disabled = true;
                        try {
                            await updateDoc(doc(db, "applications", id), { status: 'Declined' });
                            await loadApplications();
                        } catch (error) {
                            console.error("Error declining application:", error);
                            alert(`Failed to decline applicant: ${error.message || 'Check Firestore rules.'}`);
                            declineBtn.disabled = false;
                        }
                    }

                    if (deleteBtn) {
                        if (!confirm(`Delete the application from ${app.fullName || 'this applicant'}?`)) return;
                        try {
                            await deleteDoc(doc(db, "applications", id));
                            await loadApplications();
                        } catch (error) {
                            console.error("Error deleting application:", error);
                            alert(`Failed to delete application: ${error.message || 'Check Firestore rules.'}`);
                        }
                    }
                });
            }

            if (addInterpreterForm) {
                addInterpreterForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    
                    const editId = intEditIdInput ? intEditIdInput.value.trim() : '';
                    const payload = {
                        name: document.getElementById('int-name').value.trim(),
                        phone: document.getElementById('int-phone').value.trim(),
                        location: document.getElementById('int-location').value.trim(),
                        certification: document.getElementById('int-cert').value,
                        status: intStatusInput ? intStatusInput.value : 'Active'
                    };

                    const submitBtn = addInterpreterForm.querySelector('button[type="submit"]');
                    const originalText = submitBtn.textContent;
                    try {
                        submitBtn.textContent = 'Saving...';
                        submitBtn.disabled = true;
                        
                        if (editId) {
                            await updateDoc(doc(db, "interpreters", editId), payload);
                        } else {
                            payload.createdAt = new Date().toISOString();
                            await addDoc(collection(db, "interpreters"), payload);
                        }
                        
                        // Reset and close modal
                        addInterpreterForm.reset();
                        if (intEditIdInput) intEditIdInput.value = '';
                        addInterpreterOverlay.classList.add('hidden');
                        
                        // Reload roster and schedule dropdowns
                        await loadInterpreters();
                        await loadJobs();
                    } catch (error) {
                        console.error("Error saving interpreter:", error);
                        const detail = error.code ? ` (${error.code})` : '';
                        alert(`Failed to save interpreter to database${detail}: ${error.message || 'Check Firestore rules.'}`);
                    } finally {
                        submitBtn.textContent = originalText;
                        submitBtn.disabled = false;
                    }
                });
            }

            // Handle New Request Modal
            const btnNewRequest = document.getElementById('btn-new-request');
            const newRequestOverlay = document.getElementById('new-request-overlay');
            const closeRequestModal = document.getElementById('close-request-modal');
            const newRequestForm = document.getElementById('new-request-form');

            if (btnNewRequest && newRequestOverlay) {
                btnNewRequest.addEventListener('click', () => {
                    populateRequestRosterDropdown();
                    newRequestOverlay.classList.remove('hidden');
                });
            }

            if (closeRequestModal && newRequestOverlay) {
                closeRequestModal.addEventListener('click', () => {
                    newRequestOverlay.classList.add('hidden');
                });
            }

            if (newRequestForm) {
                newRequestForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const submitBtn = newRequestForm.querySelector('button[type="submit"]');
                    const originalText = submitBtn.textContent;
                    submitBtn.textContent = 'Saving...';
                    submitBtn.disabled = true;

                    const selectedInterpreter = (document.getElementById('req-assigned')?.value || '').trim();
                    const newJob = {
                        facilityName: document.getElementById('req-facility').value.trim(),
                        contactName: document.getElementById('req-contact').value.trim(),
                        email: document.getElementById('req-email').value.trim(),
                        date: document.getElementById('req-date').value,
                        time: document.getElementById('req-time').value,
                        sector: document.getElementById('req-sector').value,
                        status: selectedInterpreter ? 'Dispatched' : 'Pending',
                        assignedTo: selectedInterpreter || '',
                        billedHours: 0,
                        hourlyRate: 50,
                        createdAt: new Date().toISOString()
                    };

                    try {
                        await addDoc(collection(db, "jobs"), newJob);
                        newRequestForm.reset();
                        newRequestOverlay.classList.add('hidden');
                        await loadJobs();
                    } catch (error) {
                        console.error("Error creating dispatch request:", error);
                        const detail = error.code ? ` (${error.code})` : '';
                        alert(`Failed to create request in database${detail}: ${error.message || 'Check Firestore rules.'}`);
                    } finally {
                        submitBtn.textContent = originalText;
                        submitBtn.disabled = false;
                    }
                });
            }

            // Handle Export Payroll CSV
            const btnExportPayroll = document.getElementById('btn-export-payroll');
            if (btnExportPayroll) {
                btnExportPayroll.addEventListener('click', () => {
                    const payrollRows = allJobs.filter(j => j.status === 'Dispatched' || j.status === 'Paid');
                    if (payrollRows.length === 0) {
                        alert("No dispatched or paid jobs available to export yet.");
                        return;
                    }

                    const escapeCsv = (val) => {
                        const str = String(val ?? '');
                        return `"${str.replace(/"/g, '""')}"`;
                    };

                    const headers = ['Contractor', 'Facility', 'Date', 'Time', 'Sector', 'Hours', 'Hourly Rate ($)', 'Payout Due ($)', 'Status'];
                    const lines = [headers.map(escapeCsv).join(',')];

                    payrollRows.forEach(job => {
                        const hours = parseFloat(job.billedHours) || 0;
                        const rate = parseFloat(job.hourlyRate) || 50;
                        const total = (hours * rate).toFixed(2);
                        const payStatus = job.status === 'Paid' ? 'Paid' : 'Unpaid';

                        lines.push([
                            job.assignedTo || '',
                            job.facilityName || '',
                            job.date || '',
                            job.time || '',
                            job.sector || '',
                            hours,
                            rate.toFixed(2),
                            total,
                            payStatus
                        ].map(escapeCsv).join(','));
                    });

                    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    const today = new Date().toISOString().slice(0, 10);
                    a.href = url;
                    a.download = `oci-payroll-${today}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                });
            }
        }
    }, 500);

    const navItems = document.querySelectorAll('.sidebar-nav .nav-item');
    const viewSections = document.querySelectorAll('.view-section');

    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            const targetId = item.getAttribute('data-target');
            
            // If it's a link to an external page (like Back to Site), let it act normally
            if(!targetId) return;
            
            e.preventDefault();

            // Update active nav state
            navItems.forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');

            // Switch views
            viewSections.forEach(section => {
                section.classList.remove('active');
                if(section.id === targetId) {
                    section.classList.add('active');
                }
            });
        });
    });

    // -- BOOKKEEPING LOGIC --
    const bookkeepingTable = document.querySelector('#bookkeeping-view .data-table tbody');
    if (bookkeepingTable) {
        // Recalculate payout when hours or rate changes and save to db
        bookkeepingTable.addEventListener('input', async (e) => {
            if (e.target.classList.contains('input-hours') || e.target.classList.contains('select-rate')) {
                const row = e.target.closest('tr');
                const jobId = row.dataset.id;
                const hoursInput = row.querySelector('.input-hours');
                const rateSelect = row.querySelector('.select-rate');
                const payoutCell = row.querySelector('.payout-cell');
                
                if (hoursInput && rateSelect && payoutCell) {
                    const hours = parseFloat(hoursInput.value) || 0;
                    const rate = parseFloat(rateSelect.value) || 0;
                    const total = (hours * rate).toFixed(2);
                    payoutCell.textContent = `$${total}`;

                    if (window.firebaseDb && jobId) {
                        try {
                            const { db, doc, updateDoc } = window.firebaseDb;
                            await updateDoc(doc(db, "jobs", jobId), {
                                billedHours: hours,
                                hourlyRate: rate
                            });
                        } catch(err) {
                            console.error("Error updating bookkeeping:", err);
                        }
                    }
                }
            }
        });

        // "Mark Paid" functionality
        bookkeepingTable.addEventListener('click', async (e) => {
            if (e.target.classList.contains('btn-mark-paid')) {
                const row = e.target.closest('tr');
                const jobId = row.dataset.id;
                
                if (window.firebaseDb && jobId) {
                    try {
                        const { db, doc, updateDoc } = window.firebaseDb;
                        e.target.textContent = '...';
                        await updateDoc(doc(db, "jobs", jobId), {
                            status: 'Paid'
                        });
                        
                        const statusBadge = row.querySelector('.status');
                        statusBadge.textContent = 'Paid';
                        statusBadge.classList.remove('badge-warning');
                        statusBadge.classList.add('badge-success');
                        
                        const btnContainer = e.target.parentElement;
                        btnContainer.innerHTML = '<button class="btn-icon"><i class="fa-solid fa-file-invoice"></i></button>';
                    } catch(err) {
                        console.error("Error marking paid:", err);
                        e.target.textContent = 'Mark Paid';
                    }
                }
            }
        });
    }

    // -- DAILY SCHEDULE LOGIC --
    const scheduleTable = document.querySelector('#schedule-view .data-table tbody');
    if (scheduleTable) {
        // "Save" functionality
        scheduleTable.addEventListener('click', async (e) => {
            if (e.target.classList.contains('btn-save-job')) {
                const row = e.target.closest('tr');
                const jobId = row.dataset.id;
                const dropdown = row.querySelector('select');
                const statusBadge = row.querySelector('.status');
                
                if (dropdown && dropdown.value !== "") {
                    if (window.firebaseDb && jobId) {
                        try {
                            const { db, doc, updateDoc } = window.firebaseDb;
                            e.target.textContent = '...';
                            const selectedName = dropdown.options[dropdown.selectedIndex].text;
                            
                            await updateDoc(doc(db, "jobs", jobId), {
                                status: 'Dispatched',
                                assignedTo: selectedName
                            });
                            
                            statusBadge.textContent = 'Dispatched';
                            statusBadge.classList.remove('badge-warning');
                            statusBadge.classList.add('badge-success');
                            
                            const cell = dropdown.parentElement;
                            cell.innerHTML = `<strong>${selectedName}</strong>`;
                            
                            const btnContainer = e.target.parentElement;
                            btnContainer.innerHTML = '<button type="button" class="btn-icon btn-reassign-job" title="Reassign interpreter"><i class="fa-solid fa-pen"></i></button>';
                            
                            // Refresh schedule, bookkeeping, and metrics from Firestore
                            if (typeof window.reloadDashboardJobs === 'function') {
                                await window.reloadDashboardJobs();
                            }
                        } catch(err) {
                            console.error("Error saving job:", err);
                            e.target.textContent = 'Save';
                        }
                    }
                } else {
                    alert("Please select a contractor before saving.");
                }
            }

            // Reassign already-dispatched job from roster dropdown
            const reassignBtn = e.target.closest('.btn-reassign-job');
            if (reassignBtn) {
                const row = reassignBtn.closest('tr');
                const currentName = row.children[4]?.textContent?.trim() || '';
                const interpreters = typeof window.getDashboardInterpreters === 'function' ? window.getDashboardInterpreters() : [];

                const select = document.createElement('select');
                select.className = 'assign-dropdown';
                select.style.width = '100%';
                const defaultOpt = document.createElement('option');
                defaultOpt.value = '';
                defaultOpt.textContent = 'Assign Contractor...';
                defaultOpt.disabled = true;
                select.appendChild(defaultOpt);

                interpreters.forEach(int => {
                    const opt = document.createElement('option');
                    opt.value = int.name;
                    opt.textContent = int.name;
                    if (int.name === currentName) opt.selected = true;
                    select.appendChild(opt);
                });

                row.children[4].innerHTML = '';
                row.children[4].appendChild(select);
                row.children[5].innerHTML = '<button class="btn-primary btn-save-job" style="padding: 0.25rem 0.75rem; font-size: 0.8rem;">Save</button>';
            }
        });
    }

    // Close modals when clicking the backdrop
    ['add-interpreter-overlay', 'new-request-overlay'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('click', (e) => {
                if (e.target === el) el.classList.add('hidden');
            });
        }
    });
});

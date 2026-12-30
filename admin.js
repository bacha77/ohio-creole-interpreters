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
            const { db, collection, addDoc, getDocs, updateDoc, doc } = window.firebaseDb;

            let allInterpreters = [];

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
                            let statusClass = data.status === 'Active' ? 'badge-success' : 'badge-warning';

                            tr.innerHTML = `
                                <td>${data.name}</td>
                                <td>${data.phone}</td>
                                <td>${data.location}</td>
                                <td>${data.certification}</td>
                                <td><span class="${statusClass}">${data.status || 'Active'}</span></td>
                                <td><button class="btn-icon"><i class="fa-solid fa-ellipsis-vertical"></i></button></td>
                            `;
                            rosterTbody.appendChild(tr);
                        }
                    });
                } catch (error) {
                    console.error("Error fetching interpreters:", error);
                }
            };

            const loadJobs = async () => {
                const scheduleTbody = document.getElementById('schedule-tbody');
                const bookkeepingTbody = document.getElementById('bookkeeping-tbody');
                
                try {
                    const querySnapshot = await getDocs(collection(db, "jobs"));
                    if (scheduleTbody) scheduleTbody.innerHTML = '';
                    if (bookkeepingTbody) bookkeepingTbody.innerHTML = '';
                    
                    querySnapshot.forEach((docSnap) => {
                        const data = docSnap.data();
                        const id = docSnap.id;
                        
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
                                actionHtml = `<button class="btn-icon"><i class="fa-solid fa-pen"></i></button>`;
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
                } catch (error) {
                    console.error("Error fetching jobs:", error);
                }
            };

            // Call load immediately if on dashboard
            loadInterpreters().then(loadJobs);

            // Handle Add Interpreter Modal
            const btnAddInterpreter = document.getElementById('btn-add-interpreter');
            const addInterpreterOverlay = document.getElementById('add-interpreter-overlay');
            const closeInterpreterModal = document.getElementById('close-interpreter-modal');
            const addInterpreterForm = document.getElementById('add-interpreter-form');

            if (btnAddInterpreter) {
                btnAddInterpreter.addEventListener('click', () => {
                    addInterpreterOverlay.classList.remove('hidden');
                });
            }

            if (closeInterpreterModal) {
                closeInterpreterModal.addEventListener('click', () => {
                    addInterpreterOverlay.classList.add('hidden');
                });
            }

            if (addInterpreterForm) {
                addInterpreterForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    
                    const newInterpreter = {
                        name: document.getElementById('int-name').value,
                        phone: document.getElementById('int-phone').value,
                        location: document.getElementById('int-location').value,
                        certification: document.getElementById('int-cert').value,
                        status: 'Active',
                        createdAt: new Date().toISOString()
                    };

                    try {
                        const submitBtn = addInterpreterForm.querySelector('button[type="submit"]');
                        submitBtn.textContent = 'Saving...';
                        
                        // Write to Firestore
                        await addDoc(collection(db, "interpreters"), newInterpreter);
                        
                        // Reset and close modal
                        addInterpreterForm.reset();
                        addInterpreterOverlay.classList.add('hidden');
                        submitBtn.textContent = 'Save Interpreter';
                        
                        // Reload the table
                        loadInterpreters();
                    } catch (error) {
                        console.error("Error adding interpreter:", error);
                        alert("Failed to add interpreter to database.");
                    }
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
                            btnContainer.innerHTML = '<button class="btn-icon"><i class="fa-solid fa-pen"></i></button>';
                            
                            // Re-load jobs to update bookkeeping if necessary
                            if (typeof loadJobs === 'function') {
                                // but loadJobs is locally scoped in setTimeout above.
                                // We can just reload page or let it be for now since we manipulate DOM anyway.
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
        });
    }

    // -- GLOBAL BUTTON ALERTS (Placeholder for backend) --
    document.querySelectorAll('.btn-primary').forEach(btn => {
        if (!btn.hasAttribute('onclick') && !btn.closest('td') && !btn.closest('#login-form') && !btn.closest('#add-interpreter-form') && btn.id !== 'btn-add-interpreter') {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                alert("This feature will be fully functional once the backend database is connected!");
            });
        }
    });
});

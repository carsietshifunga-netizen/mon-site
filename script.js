// ============================================
// RESTAURANT P2P - SCRIPT PRINCIPAL
// ============================================

// Configuration globale
const CONFIG = {
    restaurantName: "Restaurant P2P",
    version: "1.0.0",
    currency: "€",
    taxRate: 0.10, // 10% TVA
    defaultTables: 12,
    timezone: "Europe/Paris"
};

// ============================================
// UTILITAIRES GÉNÉRAUX
// ============================================

/**
 * Formate un prix avec la devise
 */
function formatPrice(amount) {
    return `${parseFloat(amount).toFixed(2)} ${CONFIG.currency}`;
}

/**
 * Formate une date en français
 */
function formatDate(dateString, includeTime = false) {
    const date = new Date(dateString);
    const options = {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    };
    
    if (includeTime) {
        options.hour = '2-digit';
        options.minute = '2-digit';
    }
    
    return date.toLocaleDateString('fr-FR', options);
}

/**
 * Calcule le temps écoulé depuis une date
 */
function getTimeAgo(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);
    
    if (diffMins < 1) return "À l'instant";
    if (diffMins < 60) return `Il y a ${diffMins} min`;
    if (diffHours < 24) return `Il y a ${diffHours} h`;
    if (diffDays === 1) return "Hier";
    if (diffDays < 7) return `Il y a ${diffDays} jours`;
    
    return formatDate(dateString);
}

/**
 * Génère un ID unique
 */
function generateId(prefix = '') {
    return prefix + Date.now() + Math.random().toString(36).substr(2, 9);
}

/**
 * Valide un email
 */
function isValidEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
}

/**
 * Valide un numéro de téléphone français
 */
function isValidPhone(phone) {
    const re = /^(\+33|0)[1-9](\d{2}){4}$/;
    return re.test(phone.replace(/\s/g, ''));
}

// ============================================
// GESTION DES DONNÉES P2P
// ============================================

/**
 * Vérifie si nous sommes dans un environnement P2P
 */
function isPeerWebEnvironment() {
    return typeof DatArchive !== 'undefined' || window.location.protocol === 'dat:';
}

/**
 * Synchronise les données avec le réseau P2P
 */
async function syncDataWithPeers(dataType, data) {
    if (!isPeerWebEnvironment()) {
        console.log('Mode local - Pas de synchronisation P2P');
        return false;
    }
    
    try {
        if (typeof DatArchive !== 'undefined') {
            const archive = new DatArchive(window.location);
            const filename = `data/${dataType}.json`;
            
            // Lire les données existantes
            let existingData = [];
            try {
                const existing = await archive.readFile(filename);
                existingData = JSON.parse(existing);
            } catch (e) {
                // Fichier n'existe pas encore
            }
            
            // Fusionner avec nouvelles données
            const mergedData = mergeData(existingData, data);
            
            // Écrire les données fusionnées
            await archive.writeFile(filename, JSON.stringify(mergedData, null, 2));
            
            console.log(`✅ Données ${dataType} synchronisées avec ${mergedData.length} entrées`);
            return true;
        }
    } catch (error) {
        console.error('Erreur synchronisation P2P:', error);
        return false;
    }
}

/**
 * Fusionne intelligemment les données
 */
function mergeData(existing, newData) {
    // Simple merge par ID
    const merged = [...existing];
    
    newData.forEach(newItem => {
        const existingIndex = merged.findIndex(item => item.id === newItem.id);
        if (existingIndex !== -1) {
            // Mettre à jour l'élément existant
            merged[existingIndex] = { ...merged[existingIndex], ...newItem };
        } else {
            // Ajouter le nouvel élément
            merged.push(newItem);
        }
    });
    
    return merged;
}

// ============================================
// GESTION DES COMMANDES
// ============================================

/**
 * Calcule le total d'une commande
 */
function calculateOrderTotal(items) {
    return items.reduce((total, item) => {
        return total + (item.price * item.quantity);
    }, 0);
}

/**
 * Calcule le temps estimé de préparation
 */
function calculatePrepTime(items) {
    // Temps de base par type d'article
    const prepTimes = {
        'entrees': 10,
        'plats': 20,
        'desserts': 5,
        'boissons': 2
    };
    
    return items.reduce((total, item) => {
        // Récupérer le temps selon la catégorie
        const menu = JSON.parse(localStorage.getItem('restaurant_menu') || '[]');
        const menuItem = menu.find(m => m.id === item.id);
        
        if (menuItem && menuItem.prepTime) {
            return total + (menuItem.prepTime * item.quantity);
        }
        
        // Temps par défaut selon le type (à améliorer)
        return total + 15;
    }, 0);
}

/**
 * Vérifie la disponibilité des articles
 */
function checkItemAvailability(items) {
    const unavailableItems = [];
    const menu = JSON.parse(localStorage.getItem('restaurant_menu') || '[]');
    
    items.forEach(orderItem => {
        const menuItem = menu.find(m => m.id === orderItem.id);
        if (menuItem && !menuItem.available) {
            unavailableItems.push(menuItem.name);
        }
    });
    
    return unavailableItems;
}

// ============================================
// GESTION DU MENU
// ============================================

/**
 * Récupère le menu par catégorie
 */
function getMenuByCategory() {
    const menu = JSON.parse(localStorage.getItem('restaurant_menu') || '[]');
    const categories = {};
    
    menu.forEach(item => {
        if (!categories[item.category]) {
            categories[item.category] = [];
        }
        categories[item.category].push(item);
    });
    
    return categories;
}

/**
 * Met à jour le coût d'un plat basé sur l'inventaire
 */
function updateDishCost(dishId) {
    const menu = JSON.parse(localStorage.getItem('restaurant_menu') || '[]');
    const inventory = JSON.parse(localStorage.getItem('restaurant_inventory') || '[]');
    
    const dish = menu.find(d => d.id === dishId);
    if (!dish || !dish.ingredients) return null;
    
    let totalCost = 0;
    
    dish.ingredients.forEach(ingredient => {
        const invItem = inventory.find(i => i.id === ingredient.itemId);
        if (invItem) {
            const costPerUnit = invItem.cost;
            const costForDish = costPerUnit * ingredient.quantity;
            totalCost += costForDish;
        }
    });
    
    // Ajouter coût main d'œuvre (30%)
    totalCost *= 1.3;
    
    return totalCost;
}

// ============================================
// GESTION DES TABLES
// ============================================

/**
 * Trouve une table disponible pour un nombre de personnes
 */
function findAvailableTable(partySize) {
    const tables = JSON.parse(localStorage.getItem('restaurant_tables') || '[]');
    
    return tables.find(table => 
        table.status === 'available' && 
        table.seats >= partySize
    );
}

/**
 * Calcule le taux d'occupation
 */
function calculateOccupancyRate() {
    const tables = JSON.parse(localStorage.getItem('restaurant_tables') || '[]');
    if (tables.length === 0) return 0;
    
    const occupied = tables.filter(t => t.status === 'occupied').length;
    return Math.round((occupied / tables.length) * 100);
}

// ============================================
// GESTION DE L'INVENTAIRE
// ============================================

/**
 * Vérifie les stocks bas
 */
function checkLowStock() {
    const inventory = JSON.parse(localStorage.getItem('restaurant_inventory') || '[]');
    const lowStockItems = [];
    
    inventory.forEach(item => {
        if (item.stock < item.minStock) {
            const needed = item.minStock - item.stock;
            lowStockItems.push({
                ...item,
                needed,
                value: needed * item.cost
            });
        }
    });
    
    return lowStockItems.sort((a, b) => a.stock - b.stock);
}

/**
 * Met à jour l'inventaire après une commande
 */
function updateInventoryAfterOrder(orderItems) {
    const inventory = JSON.parse(localStorage.getItem('restaurant_inventory') || '[]');
    const menu = JSON.parse(localStorage.getItem('restaurant_menu') || '[]');
    let updated = false;
    
    orderItems.forEach(orderItem => {
        const menuItem = menu.find(m => m.id === orderItem.id);
        if (menuItem && menuItem.ingredients) {
            menuItem.ingredients.forEach(ingredient => {
                const invItem = inventory.find(i => i.id === ingredient.itemId);
                if (invItem) {
                    const quantityUsed = ingredient.quantity * orderItem.quantity;
                    invItem.stock -= quantityUsed;
                    if (invItem.stock < 0) invItem.stock = 0;
                    updated = true;
                }
            });
        }
    });
    
    if (updated) {
        localStorage.setItem('restaurant_inventory', JSON.stringify(inventory));
    }
    
    return updated;
}

// ============================================
// STATISTIQUES ET RAPPORTS
// ============================================

/**
 * Calcule les statistiques du jour
 */
function getDailyStats(date = new Date()) {
    const dateStr = date.toDateString();
    const orders = JSON.parse(localStorage.getItem('restaurant_orders') || '[]');
    
    const dailyOrders = orders.filter(order => 
        new Date(order.timestamp).toDateString() === dateStr
    );
    
    const revenue = dailyOrders.reduce((sum, order) => sum + order.total, 0);
    const avgOrderValue = dailyOrders.length > 0 ? revenue / dailyOrders.length : 0;
    
    // Compter les articles par catégorie
    const categorySales = {};
    dailyOrders.forEach(order => {
        order.items.forEach(item => {
            const menu = JSON.parse(localStorage.getItem('restaurant_menu') || '[]');
            const menuItem = menu.find(m => m.id === item.id);
            if (menuItem) {
                if (!categorySales[menuItem.category]) {
                    categorySales[menuItem.category] = 0;
                }
                categorySales[menuItem.category] += item.quantity;
            }
        });
    });
    
    return {
        date: dateStr,
        orders: dailyOrders.length,
        revenue,
        avgOrderValue,
        categorySales
    };
}

/**
 * Génère un rapport sur une période
 */
function generateReport(startDate, endDate) {
    const orders = JSON.parse(localStorage.getItem('restaurant_orders') || '[]');
    const filteredOrders = orders.filter(order => {
        const orderDate = new Date(order.timestamp);
        return orderDate >= startDate && orderDate <= endDate;
    });
    
    const revenue = filteredOrders.reduce((sum, order) => sum + order.total, 0);
    const totalItems = filteredOrders.reduce((sum, order) => 
        sum + order.items.reduce((itemSum, item) => itemSum + item.quantity, 0), 0
    );
    
    // Analyse par heure
    const hourlyAnalysis = {};
    filteredOrders.forEach(order => {
        const hour = new Date(order.timestamp).getHours();
        if (!hourlyAnalysis[hour]) {
            hourlyAnalysis[hour] = { orders: 0, revenue: 0 };
        }
        hourlyAnalysis[hour].orders++;
        hourlyAnalysis[hour].revenue += order.total;
    });
    
    return {
        period: `${formatDate(startDate)} - ${formatDate(endDate)}`,
        totalOrders: filteredOrders.length,
        totalRevenue: revenue,
        avgOrderValue: filteredOrders.length > 0 ? revenue / filteredOrders.length : 0,
        totalItems,
        hourlyAnalysis
    };
}

// ============================================
// NOTIFICATIONS
// ============================================

/**
 * Affiche une notification toast
 */
function showToast(message, type = 'info', duration = 3000) {
    // Créer le toast
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
        <div class="toast-content">
            <span class="toast-icon">${getToastIcon(type)}</span>
            <span class="toast-message">${message}</span>
            <button class="toast-close" onclick="this.parentElement.parentElement.remove()">×</button>
        </div>
    `;
    
    // Styles du toast
    toast.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${getToastColor(type)};
        color: white;
        padding: 15px 20px;
        border-radius: var(--radius);
        box-shadow: var(--shadow-lg);
        z-index: 9999;
        animation: slideIn 0.3s ease;
        max-width: 400px;
    `;
    
    // Ajouter au DOM
    document.body.appendChild(toast);
    
    // Animation d'entrée
    const style = document.createElement('style');
    style.textContent = `
        @keyframes slideIn {
            from { transform: translateX(100%); opacity: 0; }
            to { transform: translateX(0); opacity: 1; }
        }
        @keyframes slideOut {
            from { transform: translateX(0); opacity: 1; }
            to { transform: translateX(100%); opacity: 0; }
        }
        .toast-content {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .toast-close {
            background: none;
            border: none;
            color: white;
            font-size: 20px;
            cursor: pointer;
            margin-left: 10px;
        }
    `;
    document.head.appendChild(style);
    
    // Supprimer après la durée
    setTimeout(() => {
        toast.style.animation = 'slideOut 0.3s ease forwards';
        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 300);
    }, duration);
}

function getToastIcon(type) {
    const icons = {
        'success': '✅',
        'error': '❌',
        'warning': '⚠️',
        'info': 'ℹ️'
    };
    return icons[type] || 'ℹ️';
}

function getToastColor(type) {
    const colors = {
        'success': '#16a34a',
        'error': '#dc2626',
        'warning': '#f59e0b',
        'info': '#3b82f6'
    };
    return colors[type] || '#3b82f6';
}

// ============================================
// EXPORT/IMPORT DE DONNÉES
// ============================================

/**
 * Exporte toutes les données
 */
function exportAllData() {
    const data = {
        restaurant: CONFIG,
        menu: JSON.parse(localStorage.getItem('restaurant_menu') || '[]'),
        orders: JSON.parse(localStorage.getItem('restaurant_orders') || '[]'),
        tables: JSON.parse(localStorage.getItem('restaurant_tables') || '[]'),
        inventory: JSON.parse(localStorage.getItem('restaurant_inventory') || '[]'),
        reservations: JSON.parse(localStorage.getItem('restaurant_reservations') || '[]'),
        movements: JSON.parse(localStorage.getItem('restaurant_movements') || '[]'),
        exportDate: new Date().toISOString()
    };
    
    const dataStr = JSON.stringify(data, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
    
    const link = document.createElement('a');
    link.setAttribute('href', dataUri);
    link.setAttribute('download', `restaurant_backup_${new Date().toISOString().split('T')[0]}.json`);
    link.click();
    
    showToast('Données exportées avec succès!', 'success');
    return true;
}

/**
 * Importe des données
 */
function importData(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        
        reader.onload = function(event) {
            try {
                const data = JSON.parse(event.target.result);
                
                // Valider la structure
                if (!data.restaurant || !data.menu) {
                    throw new Error('Format de fichier invalide');
                }
                
                // Importer les données
                if (data.menu) localStorage.setItem('restaurant_menu', JSON.stringify(data.menu));
                if (data.orders) localStorage.setItem('restaurant_orders', JSON.stringify(data.orders));
                if (data.tables) localStorage.setItem('restaurant_tables', JSON.stringify(data.tables));
                if (data.inventory) localStorage.setItem('restaurant_inventory', JSON.stringify(data.inventory));
                if (data.reservations) localStorage.setItem('restaurant_reservations', JSON.stringify(data.reservations));
                if (data.movements) localStorage.setItem('restaurant_movements', JSON.stringify(data.movements));
                
                showToast('Données importées avec succès!', 'success');
                resolve(true);
                
            } catch (error) {
                showToast('Erreur lors de l\'import: ' + error.message, 'error');
                reject(error);
            }
        };
        
        reader.onerror = function() {
            reject(new Error('Erreur de lecture du fichier'));
        };
        
        reader.readAsText(file);
    });
}

// ============================================
// SAUVEGARDE AUTOMATIQUE
// ============================================

/**
 * Active la sauvegarde automatique
 */
function enableAutoSave(interval = 30000) { // 30 secondes
    setInterval(() => {
        const hasChanges = checkForChanges();
        if (hasChanges) {
            backupToLocalStorage();
        }
    }, interval);
}

function checkForChanges() {
    // Vérifier les timestamps de modification
    const lastSaved = localStorage.getItem('last_saved') || 0;
    const currentTime = Date.now();
    
    // Si plus de 5 minutes depuis dernière sauvegarde
    return (currentTime - lastSaved) > 300000;
}

function backupToLocalStorage() {
    const backup = {
        timestamp: new Date().toISOString(),
        data: {
            menu: JSON.parse(localStorage.getItem('restaurant_menu') || '[]'),
            orders: JSON.parse(localStorage.getItem('restaurant_orders') || '[]'),
            inventory: JSON.parse(localStorage.getItem('restaurant_inventory') || '[]')
        }
    };
    
    // Garder les 5 dernières sauvegardes
    const backups = JSON.parse(localStorage.getItem('auto_backups') || '[]');
    backups.push(backup);
    
    if (backups.length > 5) {
        backups.shift(); // Supprimer la plus ancienne
    }
    
    localStorage.setItem('auto_backups', JSON.stringify(backups));
    localStorage.setItem('last_saved', Date.now());
    
    console.log('✅ Sauvegarde automatique effectuée');
}

// ============================================
// INITIALISATION
// ============================================

/**
 * Initialise l'application
 */
function initializeApp() {
    console.log(`🚀 ${CONFIG.restaurantName} v${CONFIG.version}`);
    
    // Vérifier les données initiales
    initializeDefaultData();
    
    // Activer la sauvegarde automatique
    enableAutoSave();
    
    // Vérifier le mode P2P
    if (isPeerWebEnvironment()) {
        console.log('🌐 Mode P2P détecté');
        showToast('Connecté au réseau PeerWeb', 'success');
    } else {
        console.log('💻 Mode local');
    }
    
    // Charger les données dans la session
    loadSessionData();
}

function initializeDefaultData() {
    // Vérifier et créer les données par défaut si nécessaire
    const dataTypes = ['menu', 'orders', 'tables', 'inventory', 'reservations'];
    
    dataTypes.forEach(type => {
        if (!localStorage.getItem(`restaurant_${type}`)) {
            console.log(`Initialisation des données ${type}...`);
            // Les données par défaut sont créées dans chaque module
        }
    });
}

function loadSessionData() {
    // Charger les données fréquemment utilisées en mémoire
    window.restaurantData = {
        menu: JSON.parse(localStorage.getItem('restaurant_menu') || '[]'),
        orders: JSON.parse(localStorage.getItem('restaurant_orders') || '[]'),
        tables: JSON.parse(localStorage.getItem('restaurant_tables') || '[]')
    };
}

// ============================================
// UTILITAIRES D'INTERFACE
// ============================================

/**
 * Affiche un modal
 */
function showModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden'; // Empêcher le scroll
    }
}

/**
 * Cache un modal
 */
function hideModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'none';
        document.body.style.overflow = ''; // Rétablir le scroll
    }
}

/**
 * Met en surbrillance un élément
 */
function highlightElement(elementId, duration = 2000) {
    const element = document.getElementById(elementId);
    if (!element) return;
    
    const originalBackground = element.style.backgroundColor;
    element.style.backgroundColor = '#fef3c7';
    element.style.transition = 'background-color 0.3s ease';
    
    setTimeout(() => {
        element.style.backgroundColor = originalBackground;
    }, duration);
}

/**
 * Affiche un indicateur de chargement
 */
function showLoading(containerId, message = 'Chargement...') {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'loading-overlay';
    loadingDiv.innerHTML = `
        <div class="loading-spinner"></div>
        <div class="loading-text">${message}</div>
    `;
    
    loadingDiv.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(255, 255, 255, 0.9);
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        z-index: 1000;
    `;
    
    container.style.position = 'relative';
    container.appendChild(loadingDiv);
    
    return loadingDiv;
}

/**
 * Cache l'indicateur de chargement
 */
function hideLoading(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    const loadingDiv = container.querySelector('.loading-overlay');
    if (loadingDiv) {
        loadingDiv.remove();
    }
}

// ============================================
// INITIALISATION AUTOMATIQUE
// ============================================

// Initialiser l'application quand le DOM est chargé
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
});

// Exporter les fonctions pour utilisation globale
window.RestaurantP2P = {
    CONFIG,
    formatPrice,
    formatDate,
    getTimeAgo,
    generateId,
    isValidEmail,
    isValidPhone,
    isPeerWebEnvironment,
    syncDataWithPeers,
    calculateOrderTotal,
    calculatePrepTime,
    checkItemAvailability,
    getMenuByCategory,
    findAvailableTable,
    calculateOccupancyRate,
    checkLowStock,
    getDailyStats,
    generateReport,
    showToast,
    exportAllData,
    importData,
    showModal,
    hideModal,
    highlightElement,
    showLoading,
    hideLoading
};

// ============================================
// STYLES GLOBAUX DYNAMIQUES
// ============================================

// Ajouter des styles globaux
const globalStyles = `
    .loading-spinner {
        border: 4px solid #f3f4f6;
        border-top: 4px solid #dc2626;
        border-radius: 50%;
        width: 40px;
        height: 40px;
        animation: spin 1s linear infinite;
    }
    
    @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
    }
    
    .loading-text {
        margin-top: 10px;
        color: #6b7280;
    }
    
    .print-only {
        display: none;
    }
    
    @media print {
        .no-print {
            display: none !important;
        }
        .print-only {
            display: block !important;
        }
    }
`;

const styleSheet = document.createElement('style');
styleSheet.textContent = globalStyles;
document.head.appendChild(styleSheet);
// === SYSTÈME DE PARTAGE AVEC QR CODE ===

// Bibliothèque QR Code (CDN)
const QRCodeScript = document.createElement('script');
QRCodeScript.src = 'https://cdn.jsdelivr.net/npm/qrcode@1.5.0/build/qrcode.min.js';
document.head.appendChild(QRCodeScript);

// Variables globales
let qrCodeGenerated = false;
let currentShareLink = '';

// Ouvrir le modal de partage
function openShareModal() {
    const modal = document.getElementById('shareModal');
    modal.style.display = 'block';
    document.body.style.overflow = 'hidden';
    
    // Générer le lien de partage
    generateShareLink();
    
    // Générer le QR Code (après chargement de la librairie)
    if (!qrCodeGenerated) {
        setTimeout(() => {
            generateQRCode();
            qrCodeGenerated = true;
        }, 500);
    }
}

// Fermer le modal
function closeShareModal() {
    const modal = document.getElementById('shareModal');
    modal.style.display = 'none';
    document.body.style.overflow = 'auto';
}

// Générer le lien de partage
function generateShareLink() {
    // Si nous sommes sur localhost, créer un lien explicatif
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        currentShareLink = 'https://github.com/restaurant-p2p/demo';
    } else {
        currentShareLink = window.location.href;
    }
    
    document.getElementById('shareLink').value = currentShareLink;
}

// Générer le QR Code
function generateQRCode() {
    const canvas = document.getElementById('qrCodeCanvas');
    const qrContainer = document.getElementById('qrCodeContainer');
    
    // Nettoyer le conteneur
    qrContainer.innerHTML = '<canvas id="qrCodeCanvas"></canvas>';
    
    // Options du QR Code
    const options = {
        width: 170,
        height: 170,
        colorDark: "#0f172a",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
    };
    
    try {
        // Générer le QR Code
        QRCode.toCanvas(canvas, currentShareLink, options, (error) => {
            if (error) {
                console.error('Erreur génération QR Code:', error);
                qrContainer.innerHTML = `
                    <div style="color: #dc2626; text-align: center; padding: 2rem;">
                        <p>⚠️ Erreur de génération du QR Code</p>
                        <p>Lien : ${currentShareLink}</p>
                    </div>
                `;
            }
        });
    } catch (error) {
        console.error('Librairie QR Code non chargée:', error);
        qrContainer.innerHTML = `
            <div style="text-align: center; padding: 1rem;">
                <p>Veuillez recharger la page</p>
                <button onclick="location.reload()" style="
                    background: var(--primary-color);
                    color: white;
                    border: none;
                    padding: 0.5rem 1rem;
                    border-radius: 5px;
                    cursor: pointer;
                    margin-top: 1rem;
                ">
                    Recharger
                </button>
            </div>
        `;
    }
}

// Copier le lien dans le presse-papier
function copyShareLink() {
    const shareInput = document.getElementById('shareLink');
    const copyBtn = document.querySelector('.btn-copy');
    const copyIcon = document.getElementById('copyIcon');
    const copyText = document.getElementById('copyText');
    
    navigator.clipboard.writeText(shareInput.value).then(() => {
        // Changer l'apparence du bouton
        copyBtn.classList.add('copied');
        copyIcon.textContent = '✅';
        copyText.textContent = 'Copié !';
        
        // Afficher notification
        showCopyNotification();
        
        // Revenir à l'état initial après 2 secondes
        setTimeout(() => {
            copyBtn.classList.remove('copied');
            copyIcon.textContent = '📋';
            copyText.textContent = 'Copier';
        }, 2000);
    }).catch(err => {
        console.error('Erreur de copie:', err);
        // Fallback pour anciens navigateurs
        shareInput.select();
        document.execCommand('copy');
        showCopyNotification();
    });
}

// Afficher notification de copie
function showCopyNotification() {
    // Supprimer l'ancienne notification si elle existe
    const oldNotification = document.querySelector('.copy-notification');
    if (oldNotification) {
        oldNotification.remove();
    }
    
    // Créer nouvelle notification
    const notification = document.createElement('div');
    notification.className = 'copy-notification';
    notification.innerHTML = `
        <span>✅</span>
        <span>Lien copié dans le presse-papier !</span>
    `;
    
    document.body.appendChild(notification);
    
    // Supprimer après 2.5 secondes
    setTimeout(() => {
        if (notification.parentNode) {
            notification.remove();
        }
    }, 2500);
}

// Télécharger le QR Code
function downloadQRCode() {
    const canvas = document.getElementById('qrCodeCanvas');
    const link = document.createElement('a');
    
    // Convertir canvas en URL
    link.href = canvas.toDataURL('image/png');
    link.download = 'restaurant-p2p-qrcode.png';
    link.click();
}

// Partager via WhatsApp
function shareViaWhatsApp() {
    const text = encodeURIComponent(`🍽️ Découvrez RestaurantP2P - Système de gestion pour restaurant\n\n${currentShareLink}\n\n🚀 Fonctionne directement dans le navigateur, sans installation !`);
    window.open(`https://wa.me/?text=${text}`, '_blank');
}

// Partager via Email
function shareViaEmail() {
    const subject = encodeURIComponent('🍽️ RestaurantP2P - Système de gestion pour restaurant');
    const body = encodeURIComponent(`Bonjour !

Je te partage RestaurantP2P, un excellent système de gestion pour restaurant :

🔗 ${currentShareLink}

✨ Fonctionnalités :
• Tableau de bord en temps réel
• Gestion des commandes et tables
• Inventaire et stocks
• Statistiques détaillées
• Mode hors-ligne disponible

Aucune installation requise, ça fonctionne directement dans le navigateur !

Bonne découverte !`);
    
    window.open(`mailto:?subject=${subject}&body=${body}`, '_blank');
}

// Partager via Telegram
function shareViaTelegram() {
    const text = encodeURIComponent(`🍽️ RestaurantP2P - Système de gestion pour restaurant\n\n${currentShareLink}\n\n🚀 Directement dans le navigateur, sans installation !`);
    window.open(`https://t.me/share/url?url=${encodeURIComponent(currentShareLink)}&text=${text}`, '_blank');
}

// Détecter clic en dehors du modal pour fermer
document.addEventListener('click', (event) => {
    const modal = document.getElementById('shareModal');
    const modalContent = document.querySelector('.modal-content');
    
    if (modal.style.display === 'block' && !modalContent.contains(event.target) && 
        !event.target.closest('.share-btn')) {
        closeShareModal();
    }
});

// Fermer avec la touche Échap
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        closeShareModal();
    }
});

// Initialiser le lien de partage au chargement
document.addEventListener('DOMContentLoaded', () => {
    generateShareLink();
    
    // Ajouter une info-bulle au bouton de partage
    const shareBtn = document.querySelector('.share-btn');
    shareBtn.setAttribute('aria-label', 'Partager cette application avec vos amis');
    
    // Ajouter un événement pour mobile (touch)
    shareBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        openShareModal();
    });
});
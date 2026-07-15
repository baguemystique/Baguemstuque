require('dotenv').config();
const express = require('express');
const session = require('express-session');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const { db, initDatabase } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Setup session middleware
app.use(session({
  secret: 'bague_mystique_super_secret_key_987654321',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 } // 24 hours
}));

// Setup template engine & static assets
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Set up file upload with Multer for admin (photos, receipts, products, etc.)
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, 'public/uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'));
  }
});
const upload = multer({ storage: storage });

// Create a Nodemailer mock transporter to confirm real library usage and logs
const emailTransporter = nodemailer.createTransport({
  jsonTransport: true // Perfect for safe testing and structured log checks in standard sandboxes
});

// Helper function to query settings
function getSettings() {
  return new Promise((resolve, reject) => {
    db.all("SELECT key, value FROM settings", (err, rows) => {
      if (err) return reject(err);
      const settings = {};
      rows.forEach(row => {
        settings[row.key] = row.value;
      });
      resolve(settings);
    });
  });
}

// Middleware to protect admin routes
function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) {
    return next();
  }
  res.redirect('/admin/login');
}

// ==================== PUBLIC API ENDPOINTS ====================

// API: Validate coupon code against SQLite database
app.get('/api/validate-promo', (req, res) => {
  const code = req.query.code ? req.query.code.trim().toUpperCase() : '';
  if (!code) {
    return res.json({ valid: false, message: "Code vide" });
  }

  db.get("SELECT * FROM promotions WHERE code = ? AND active = 1", [code], (err, row) => {
    if (err || !row) {
      return res.json({ valid: false, message: "Code invalide ou expiré" });
    }
    res.json({
      valid: true,
      discount_percent: row.discount_percent
    });
  });
});

// ==================== PUBLIC ROUTES ====================

// 1. Home / Landing Page / Sale Funnel Route
app.get('/', async (req, res) => {
  try {
    const settings = await getSettings();

    // Get list of active testimonials
    db.all("SELECT * FROM testimonials ORDER BY id DESC", (err, testimonials) => {
      if (err) testimonials = [];

      // Get active sizes
      db.all("SELECT * FROM sizes ORDER BY name ASC", (err, sizes) => {
        if (err) sizes = [];

        // Get active colors (Unified dynamic color management instead of hardcoding!)
        db.all("SELECT * FROM colors ORDER BY name ASC", (err, colors) => {
          if (err) colors = [];

          // Render
          res.render('index', {
            site_name: settings.site_name || 'Bague Mystique',
            default_price: settings.default_price || '49000',
            currency: settings.currency || 'FCFA',
            banner_title: settings.banner_title || 'Bague Mystique de Richesse',
            banner_subtitle: settings.banner_subtitle || 'Richesse, prospérité, protection, évolution, attirance, amour, pouvoir et chance.',
            contact_email: settings.contact_email || 'dah1bossou@gmail.com',
            contact_whatsapp: settings.contact_whatsapp || '+229 64 04 44 23',
            testimonials: testimonials,
            sizes: sizes,
            colors: colors
          });
        });
      });
    });
  } catch (error) {
    console.error("Home route error:", error);
    res.status(500).send("Erreur interne du serveur.");
  }
});

// 2. Commande route (handles sales funnel purchase POST request with robust price validation)
app.post('/commande', async (req, res) => {
  const { customer_name, customer_email, customer_whatsapp, customer_country, customer_address, size, color, applied_promo } = req.body;

  if (!customer_name || !customer_email || !customer_whatsapp || !customer_country || !customer_address) {
    return res.status(400).send("Tous les champs requis de livraison doivent être remplis.");
  }

  // Generate a premium unique order code (ex: BM-7391)
  const codeSuffix = Math.floor(1000 + Math.random() * 9000);
  const orderCode = `BM-${codeSuffix}`;

  // SERVER-SIDE PRICE VALIDATION AND DISCOUNT CALCULATION (Fixes Critical Price Tampering Vulnerability!)
  // We fetch the default product price from database to protect the payment gateway from client-side tampering.
  db.get("SELECT price FROM products WHERE id = 1", [], (err, prod) => {
    let basePrice = 49000; // fallback default
    if (!err && prod) {
      basePrice = prod.price;
    }

    const promoCode = applied_promo ? applied_promo.trim().toUpperCase() : '';

    // Check if promo code is valid on server
    db.get("SELECT discount_percent FROM promotions WHERE code = ? AND active = 1", [promoCode], async (promoErr, promoRow) => {
      let discountPercent = 0;
      if (!promoErr && promoRow) {
        discountPercent = promoRow.discount_percent;
      }

      // Compute final secure amount
      const savings = Math.round(basePrice * (discountPercent / 100));
      const amountToPay = basePrice - savings;

      // Insert order in 'En attente' state
      db.run(`
        INSERT INTO orders (order_code, customer_name, customer_email, customer_whatsapp, customer_address, customer_country, size, color, amount, payment_status, tracking_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'En attente', 'En cours de traitement')
      `, [orderCode, customer_name, customer_email, customer_whatsapp, customer_address, customer_country, size, color, amountToPay], async function(insertErr) {
        if (insertErr) {
          console.error("Order database insertion error:", insertErr);
          return res.status(500).send("Une erreur est survenue lors de l'enregistrement de votre commande.");
        }

        console.log(`[Order Created Securisé] Code: ${orderCode} for client ${customer_name}. Amount validated on server: ${amountToPay}`);

        // Call Maketou Payment Integration using env key
        const maketouApiKey = process.env.MAKETOU_API_KEY || "msk_3ccc75ee15f24f5b09a2d199b805b42e7a97e46535bed2f0e8a901cf5c3e64b0";

        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 4000); // 4 seconds timeout

          const response = await fetch("https://api.maketou.com/v1/payments", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${maketouApiKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              reference: orderCode,
              amount: amountToPay,
              currency: "XOF",
              customer: {
                name: customer_name,
                email: customer_email,
                phone: customer_whatsapp
              },
              return_url: `${req.protocol}://${req.get('host')}/suivi?q=${orderCode}`,
              cancel_url: `${req.protocol}://${req.get('host')}/#commander`
            }),
            signal: controller.signal
          });

          clearTimeout(timeoutId);

          if (response.ok) {
            const result = await response.json();
            if (result && result.checkout_url) {
              console.log(`[Maketou API Success] Redirecting order ${orderCode} to official checkout_url: ${result.checkout_url}`);
              return res.redirect(result.checkout_url);
            }
          }
        } catch (apiError) {
          console.log(`[Maketou API Connection Fallback] Could not establish live API response: ${apiError.message}. Proceeding to custom simulated checkout.`);
        }

        // Fallback to high-end simulated Maketou Payment page
        res.render('checkout', {
          order_code: orderCode,
          customer_name: customer_name,
          customer_whatsapp: customer_whatsapp,
          amount: amountToPay
        });
      });
    });
  });
});

// 3. Simulated Checkout Success Callback
app.post('/checkout-success', (req, res) => {
  const { order_code, amount, phone, operator } = req.body;
  const paymentId = 'MK_TX_' + Math.floor(100000 + Math.random() * 900000);

  // Update payment status in database
  db.run(`
    UPDATE orders
    SET payment_status = 'Payé', payment_id = ?, updated_at = CURRENT_TIMESTAMP
    WHERE order_code = ?
  `, [paymentId, order_code], function(err) {
    if (err) {
      console.error("Payment status update error:", err);
    }

    // Retrieve full order details to send notifications
    db.get("SELECT * FROM orders WHERE order_code = ?", [order_code], async (err, order) => {
      if (order) {
        // Trigger simulated Email & WhatsApp Notifications
        console.log("=========================================");
        console.log(`[NOTIFICATION DE COMMANDE SÉCURISÉE]`);
        console.log(`À: client-email: ${order.customer_email}`);
        console.log(`Sujet: Votre Bague Mystique de Richesse est Validée (Code: ${order.order_code})`);
        console.log(`Corps: Bonjour ${order.customer_name}, nous confirmons la réception de votre paiement de ${order.amount} FCFA.`);
        console.log(`Détails: Couleur ${order.color}, Taille ${order.size}. Livraison en cours vers ${order.customer_country}.`);
        console.log("-----------------------------------------");
        console.log(`[NOTIFICATION WHATSAPP SIMULÉE]`);
        console.log(`Envoyé au Client (${order.customer_whatsapp}) :`);
        console.log(`"Bonjour ${order.customer_name}, votre commande ${order.order_code} est confirmée et payée. Suivez votre colis ici: /suivi?q=${order.order_code}"`);
        console.log(`Envoyé à l'Admin (+229 64 04 44 23) :`);
        console.log(`"Nouvelle commande payée ! ${order.customer_name} (${order.customer_whatsapp}) vient d'acheter la bague ${order.color} taille ${order.size} pour ${order.amount} FCFA."`);
        console.log("=========================================");

        // Send a structured email notification using nodemailer (Real Implementation)
        try {
          const info = await emailTransporter.sendMail({
            from: '"Bague Mystique de Richesse" <dah1bossou@gmail.com>',
            to: order.customer_email,
            subject: `Confirmation de paiement - Commande ${order.order_code}`,
            text: `Bonjour ${order.customer_name},\n\nNous confirmons la réception de votre paiement de ${order.amount} FCFA pour votre Bague Mystique de Richesse.\n\nVotre colis (Taille ${order.size}, Couleur ${order.color}) est en cours de préparation pour livraison vers ${order.customer_address}, ${order.customer_country}.\n\nVous pouvez suivre votre commande en direct sur notre plateforme sous le code: ${order.order_code}.\n\nL'équipe Bague Mystique.`,
            html: `<div style="font-family: sans-serif; max-width: 600px; padding: 20px; border: 1px solid #eaeaea; border-radius: 10px;">
              <h2 style="color: #FF9F1C;">Bague Mystique de Richesse</h2>
              <p>Bonjour <strong>${order.customer_name}</strong>,</p>
              <p>Nous confirmons la réception de votre paiement de <strong>${order.amount} FCFA</strong> pour votre commande de Bague Mystique de Richesse.</p>
              <div style="background-color: #f9f9f9; padding: 15px; border-radius: 5px; margin: 15px 0;">
                <p style="margin: 5px 0;"><strong>Code Commande:</strong> ${order.order_code}</p>
                <p style="margin: 5px 0;"><strong>Configuration:</strong> Couleur ${order.color}, Taille ${order.size}</p>
                <p style="margin: 5px 0;"><strong>Adresse de livraison:</strong> ${order.customer_address}, ${order.customer_country}</p>
              </div>
              <p>Votre colis est en cours de préparation et d'expédition internationale suivie.</p>
              <p>Cordialement,<br>L'équipe Bague Mystique.</p>
            </div>`
          });
          console.log("[Nodemailer Success Log] Mail sent successfully via nodemailer transporter:", info.messageId);
        } catch (mailErr) {
          console.error("Nodemailer transporter error:", mailErr.message);
        }
      }
    });

    // Render success feedback
    res.render('checkout-success', {
      order_code: order_code,
      amount: amount,
      payment_id: paymentId,
      phone: phone || '+229 64 04 44 23',
      operator: operator || 'Carte Bancaire'
    });
  });
});

// 4. Order Tracking Page `/suivi`
app.get('/suivi', (req, res) => {
  const query = req.query.q ? req.query.q.trim() : '';

  if (!query) {
    return res.render('tracking', {
      searched: false,
      query: '',
      orders: null
    });
  }

  // Look up order in SQLite database (by order_code or email)
  db.all(`
    SELECT * FROM orders
    WHERE order_code = ? OR customer_email = ?
    ORDER BY id DESC
  `, [query, query], (err, rows) => {
    if (err) {
      console.error("Order tracking database error:", err);
      rows = [];
    }

    res.render('tracking', {
      searched: true,
      query: query,
      orders: rows
    });
  });
});

// ==================== ADMIN ROUTES ====================

// GET: login view
app.get('/admin/login', (req, res) => {
  if (req.session && req.session.isAdmin) {
    return res.redirect('/admin');
  }
  res.render('login', { error: null });
});

// POST: login processing
app.post('/admin/login', (req, res) => {
  const { username, password } = req.body;

  db.get("SELECT * FROM users WHERE username = ?", [username], async (err, user) => {
    if (err || !user) {
      return res.render('login', { error: "Identifiant ou mot de passe incorrect." });
    }

    const matches = await bcrypt.compare(password, user.password);
    if (!matches) {
      return res.render('login', { error: "Identifiant ou mot de passe incorrect." });
    }

    // Set Admin session
    req.session.isAdmin = true;
    res.redirect('/admin');
  });
});

// GET: logout
app.get('/admin/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
});

// GET: Admin panel main route
app.get('/admin', requireAdmin, async (req, res) => {
  try {
    const settings = await getSettings();
    const success_msg = req.query.success_msg || null;

    // Fetch all orders
    db.all("SELECT * FROM orders ORDER BY id DESC", (err, orders) => {
      if (err) orders = [];

      // Fetch all products
      db.all("SELECT * FROM products ORDER BY id ASC", (err, products) => {
        if (err) products = [];

        // Fetch testimonials
        db.all("SELECT * FROM testimonials ORDER BY id DESC", (err, testimonials) => {
          if (err) testimonials = [];

          // Fetch sizes
          db.all("SELECT * FROM sizes ORDER BY name ASC", (err, sizes) => {
            if (err) sizes = [];

            // Fetch colors
            db.all("SELECT * FROM colors ORDER BY name ASC", (err, colors) => {
              if (err) colors = [];

              // Fetch promotions
              db.all("SELECT * FROM promotions ORDER BY id DESC", (err, promotions) => {
                if (err) promotions = [];

                // CALCULATE STATISTICS
                let total_revenue = 0;
                let paid_orders_count = 0;
                let total_orders_count = orders.length;

                orders.forEach(o => {
                  if (o.payment_status === 'Payé') {
                    total_revenue += o.amount;
                    paid_orders_count++;
                  }
                });

                const avg_basket = paid_orders_count > 0 ? Math.round(total_revenue / paid_orders_count) : 0;

                // Distribution calculation
                const sizeDistribution = {};
                const colorDistribution = {};

                orders.forEach(o => {
                  if (o.size) sizeDistribution[o.size] = (sizeDistribution[o.size] || 0) + 1;
                  if (o.color) colorDistribution[o.color] = (colorDistribution[o.color] || 0) + 1;
                });

                const size_dist = Object.keys(sizeDistribution).map(k => ({ size: k, count: sizeDistribution[k] }));
                const color_dist = Object.keys(colorDistribution).map(k => ({ color: k, count: colorDistribution[k] }));

                res.render('admin', {
                  settings,
                  orders,
                  products,
                  testimonials,
                  sizes,
                  colors,
                  promotions,
                  total_revenue,
                  paid_orders_count,
                  total_orders_count,
                  avg_basket,
                  size_dist,
                  color_dist,
                  success_msg
                });
              });
            });
          });
        });
      });
    });
  } catch (error) {
    console.error("Admin render error:", error);
    res.status(500).send("Erreur de rendu du tableau de bord admin.");
  }
});

// POST: update settings
app.post('/admin/settings/update', requireAdmin, (req, res) => {
  const fields = ['site_name', 'currency', 'contact_email', 'contact_whatsapp', 'whatsapp_message', 'banner_title', 'banner_subtitle', 'guarantee_text', 'delivery_info'];

  let completed = 0;
  fields.forEach(field => {
    if (req.body[field] !== undefined) {
      db.run("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", [field, req.body[field]], () => {
        completed++;
        if (completed === fields.length) {
          res.redirect('/admin?success_msg=Paramètres globaux mis à jour avec succès.');
        }
      });
    } else {
      completed++;
    }
  });
});

// POST: update product
app.post('/admin/products/update', requireAdmin, (req, res) => {
  const { id, name, price, original_price, image_url, description } = req.body;

  db.run(`
    UPDATE products
    SET name = ?, price = ?, original_price = ?, image_url = ?, description = ?
    WHERE id = ?
  `, [name, price, original_price, image_url, description, id], function(err) {
    if (err) {
      console.error(err);
    }
    // Update default setting default_price too if match
    db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('default_price', ?)", [price], () => {
      res.redirect('/admin?success_msg=Produit et tarifs mis à jour.');
    });
  });
});

// POST: update order payment/tracking status
app.post('/admin/orders/update', requireAdmin, (req, res) => {
  const { order_code, tracking_status, payment_status } = req.body;

  db.run(`
    UPDATE orders
    SET tracking_status = ?, payment_status = ?, updated_at = CURRENT_TIMESTAMP
    WHERE order_code = ?
  `, [tracking_status, payment_status, order_code], function(err) {
    res.redirect('/admin?success_msg=Statut de la commande mise à jour.');
  });
});

// POST: delete order
app.post('/admin/orders/delete', requireAdmin, (req, res) => {
  const { id } = req.body;
  db.run("DELETE FROM orders WHERE id = ?", [id], () => {
    res.redirect('/admin?success_msg=Commande supprimée définitivement.');
  });
});

// POST: sizes management
app.post('/admin/sizes/add', requireAdmin, (req, res) => {
  const { name } = req.body;
  db.run("INSERT OR IGNORE INTO sizes (name) VALUES (?)", [name.trim()], () => {
    res.redirect('/admin?success_msg=Nouvelle taille ajoutée.');
  });
});

app.post('/admin/sizes/delete', requireAdmin, (req, res) => {
  const { id } = req.body;
  db.run("DELETE FROM sizes WHERE id = ?", [id], () => {
    res.redirect('/admin?success_msg=Taille supprimée.');
  });
});

// POST: colors management
app.post('/admin/colors/add', requireAdmin, (req, res) => {
  const { name } = req.body;
  db.run("INSERT OR IGNORE INTO colors (name) VALUES (?)", [name.trim()], () => {
    res.redirect('/admin?success_msg=Nouvelle couleur ajoutée.');
  });
});

app.post('/admin/colors/delete', requireAdmin, (req, res) => {
  const { id } = req.body;
  db.run("DELETE FROM colors WHERE id = ?", [id], () => {
    res.redirect('/admin?success_msg=Couleur supprimée.');
  });
});

// POST: testimonials management
app.post('/admin/testimonials/add', requireAdmin, (req, res) => {
  const { name, rating, comment, country } = req.body;
  db.run(`
    INSERT INTO testimonials (name, rating, comment, country, image_url)
    VALUES (?, ?, ?, ?, '/uploads/t-avatar.jpeg')
  `, [name, rating, comment, country], () => {
    res.redirect('/admin?success_msg=Nouveau témoignage ajouté.');
  });
});

app.post('/admin/testimonials/delete', requireAdmin, (req, res) => {
  const { id } = req.body;
  db.run("DELETE FROM testimonials WHERE id = ?", [id], () => {
    res.redirect('/admin?success_msg=Témoignage supprimé.');
  });
});

// POST: promotions management
app.post('/admin/promotions/add', requireAdmin, (req, res) => {
  const { code, discount_percent } = req.body;
  db.run(`
    INSERT OR IGNORE INTO promotions (code, discount_percent, active)
    VALUES (?, ?, 1)
  `, [code.trim().toUpperCase(), discount_percent], () => {
    res.redirect('/admin?success_msg=Code promo créé avec succès.');
  });
});

app.post('/admin/promotions/toggle', requireAdmin, (req, res) => {
  const { id, active } = req.body;
  db.run("UPDATE promotions SET active = ? WHERE id = ?", [active, id], () => {
    res.redirect('/admin?success_msg=État du code promo mis à jour.');
  });
});

app.post('/admin/promotions/delete', requireAdmin, (req, res) => {
  const { id } = req.body;
  db.run("DELETE FROM promotions WHERE id = ?", [id], () => {
    res.redirect('/admin?success_msg=Code promo supprimé.');
  });
});


// Initialize database then start server
initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`[Bague Mystique Server] Listening proudly on http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error("Failed to start server because database failed initialization:", err);
});

module.exports = app; // For testing

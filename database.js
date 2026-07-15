const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

function initDatabase() {
  return new Promise((resolve, reject) => {
    db.serialize(async () => {
      // 1. Create tables
      db.run(`
        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          key TEXT UNIQUE,
          value TEXT
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS products (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT,
          description TEXT,
          price REAL,
          original_price REAL,
          image_url TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_code TEXT UNIQUE,
          customer_name TEXT,
          customer_email TEXT,
          customer_whatsapp TEXT,
          customer_address TEXT,
          customer_country TEXT,
          size TEXT,
          color TEXT,
          amount REAL,
          payment_status TEXT DEFAULT 'En attente', -- 'En attente', 'Payé', 'Échoué'
          payment_id TEXT,
          tracking_status TEXT DEFAULT 'En cours de traitement', -- 'En cours de traitement', 'Expédié', 'Livré'
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS testimonials (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT,
          rating INTEGER,
          comment TEXT,
          country TEXT,
          image_url TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS promotions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT UNIQUE,
          discount_percent INTEGER,
          active INTEGER DEFAULT 1
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT UNIQUE,
          password TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS colors (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT UNIQUE
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS sizes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT UNIQUE
        )
      `);

      // 2. Seed initial data if tables are empty

      // Admin user: admin / admin123
      const adminHash = await bcrypt.hash('admin123', 10);
      db.run(`
        INSERT OR IGNORE INTO users (id, username, password)
        VALUES (1, 'admin', ?)
      `, [adminHash]);

      // Global Settings
      const defaultSettings = [
        ['site_name', 'Bague Mystique'],
        ['contact_email', 'dah1bossou@gmail.com'],
        ['contact_whatsapp', '+229 64 04 44 23'],
        ['whatsapp_message', 'Bonjour, je souhaite commander une Bague Mystique de Richesse.'],
        ['banner_title', 'Bague Mystique de Richesse'],
        ['banner_subtitle', 'Richesse, prospérité, protection, évolution, attirance, amour, pouvoir et chance. Autant de vertus traditionnellement associées à cet objet de croyance et de haute tradition.'],
        ['guarantee_text', 'Satisfaction 100% ou remboursement selon nos conditions de vente.'],
        ['delivery_info', 'Livraison disponible partout dans le monde entier.'],
        ['default_price', '50000'], // in XOF or global currency
        ['currency', 'FCFA']
      ];

      for (const [key, val] of defaultSettings) {
        db.run(`
          INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)
        `, [key, val]);
      }

      // Default Product
      db.get("SELECT COUNT(*) as count FROM products", (err, row) => {
        if (!err && row.count === 0) {
          db.run(`
            INSERT INTO products (name, description, price, original_price, image_url)
            VALUES (?, ?, ?, ?, ?)
          `, [
            'Bague Mystique de Richesse',
            'La légendaire Bague Mystique de Richesse, un symbole ancestral de chance, d’évolution et de prospérité.',
            49000,
            99000,
            '/uploads/ring-gold.jpeg'
          ]);
        }
      });

      // Default Testimonials
      db.get("SELECT COUNT(*) as count FROM testimonials", (err, row) => {
        if (!err && row.count === 0) {
          const defaultReviews = [
            ['Amadou Diallo', 5, 'Depuis que je porte cette bague, je me sens extrêmement confiant et protégé dans mes affaires. Le design est magnifique.', 'Sénégal', '/uploads/t1.jpeg'],
            ['Grace Koffi', 5, 'Un bijou d’une élégance rare. La livraison a été rapide en Côte d’Ivoire, merci au service client !', 'Côte d’Ivoire', '/uploads/t2.jpeg'],
            ['Jean-Pierre Bemba', 5, 'Conforme aux photos, superbe qualité de finition. Un vrai symbole d’évolution personnelle.', 'Congo', '/uploads/t3.jpeg']
          ];
          for (const [name, rating, comment, country, img] of defaultReviews) {
            db.run(`
              INSERT INTO testimonials (name, rating, comment, country, image_url)
              VALUES (?, ?, ?, ?, ?)
            `, [name, rating, comment, country, img]);
          }
        }
      });

      // Default Colors
      const defaultColors = ['Or / Gold', 'Argent / Silver'];
      for (const color of defaultColors) {
        db.run(`INSERT OR IGNORE INTO colors (name) VALUES (?)`, [color]);
      }

      // Default Sizes
      const defaultSizes = ['54', '56', '58', '60', '62', '64', '66'];
      for (const size of defaultSizes) {
        db.run(`INSERT OR IGNORE INTO sizes (name) VALUES (?)`, [size]);
      }

      // Default Promotions
      db.run(`INSERT OR IGNORE INTO promotions (code, discount_percent, active) VALUES ('PROMO20', 20, 1)`);
      db.run(`INSERT OR IGNORE INTO promotions (code, discount_percent, active) VALUES ('MYSTIQUE10', 10, 1)`);

      resolve();
    });
  });
}

module.exports = {
  db,
  initDatabase
};

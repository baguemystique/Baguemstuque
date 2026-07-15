const { db, initDatabase } = require('./database');
const assert = require('assert');

async function runSimulation() {
  console.log("Starting Sales Funnel and Order Tracking Integration Test...");

  await initDatabase();
  console.log("✓ Database initialized.");

  // Simulate inserting a new order
  const orderCode = 'BM-TEST1234';
  const customerName = 'Jean Dupont';
  const customerEmail = 'jean.dupont@test.com';

  db.run(`
    INSERT INTO orders (order_code, customer_name, customer_email, customer_whatsapp, customer_address, customer_country, size, color, amount, payment_status, tracking_status)
    VALUES (?, ?, ?, '+22964044423', '123 Rue de la Chance', 'Bénin', '60', 'Or / Gold', 49000, 'En attente', 'En cours de traitement')
  `, [orderCode, customerName, customerEmail], function(err) {
    if (err) {
      console.error("✕ Failed to insert test order:", err);
      process.exit(1);
    }
    console.log(`✓ Test Order ${orderCode} inserted into database.`);

    // Perform tracking search (similar to the /suivi route logic)
    db.get("SELECT * FROM orders WHERE order_code = ?", [orderCode], (err, row) => {
      if (err || !row) {
        console.error("✕ Failed to retrieve test order by tracking code:", err);
        process.exit(1);
      }

      console.log(`✓ Retrieved order details from database:`);
      console.log(`   - Code: ${row.order_code}`);
      console.log(`   - Client: ${row.customer_name}`);
      console.log(`   - Statut de Paiement: ${row.payment_status}`);
      console.log(`   - Statut de Livraison: ${row.tracking_status}`);

      assert.strictEqual(row.customer_name, customerName);
      assert.strictEqual(row.payment_status, 'En attente');
      assert.strictEqual(row.tracking_status, 'En cours de traitement');

      // Now simulate payment processing
      db.run(`
        UPDATE orders
        SET payment_status = 'Payé', payment_id = 'MK_TX_TEST_999'
        WHERE order_code = ?
      `, [orderCode], function(err) {
        if (err) {
          console.error("✕ Failed to update payment status:", err);
          process.exit(1);
        }
        console.log("✓ Updated payment status to 'Payé'.");

        db.get("SELECT * FROM orders WHERE order_code = ?", [orderCode], (err, updatedRow) => {
          assert.strictEqual(updatedRow.payment_status, 'Payé');
          assert.strictEqual(updatedRow.payment_id, 'MK_TX_TEST_999');
          console.log("✓ Verification of paid order successful.");

          // Cleanup test record
          db.run("DELETE FROM orders WHERE order_code = ?", [orderCode], () => {
            console.log("✓ Cleaned up test order. ALL FUNNEL TRACKING TESTS PASSED.");
            process.exit(0);
          });
        });
      });
    });
  });
}

runSimulation();

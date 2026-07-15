const { initDatabase } = require('./database');

async function testInit() {
  try {
    await initDatabase();
    console.log('DATABASE_INITIALIZED_SUCCESSFULLY');
    process.exit(0);
  } catch (error) {
    console.error('Database initialization failed:', error);
    process.exit(1);
  }
}

testInit();

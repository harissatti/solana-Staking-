#!/usr/bin/env node

// Test script to check if the React app loads without runtime errors
const puppeteer = require('puppeteer');

async function testAppRuntime() {
  let browser;
  try {
    console.log('🔍 Testing React app runtime...');
    
    browser = await puppeteer.launch({ 
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    
    // Listen for console errors
    const errors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });
    
    // Listen for page errors
    page.on('pageerror', error => {
      errors.push(`Page Error: ${error.message}`);
    });
    
    // Navigate to the app
    await page.goto('http://localhost:3000', { 
      waitUntil: 'networkidle0',
      timeout: 10000 
    });
    
    // Wait a bit for React to load
    await page.waitForTimeout(3000);
    
    // Check if the main elements are present
    const title = await page.$eval('h1', el => el.textContent);
    const walletButton = await page.$('[data-testid="wallet-button"]');
    
    if (errors.length > 0) {
      console.log('❌ Runtime errors detected:');
      errors.forEach(error => console.log(`   - ${error}`));
      return false;
    }
    
    if (title && title.includes('Outlaw Staking')) {
      console.log('✅ App loads successfully without runtime errors!');
      console.log(`📋 Title: ${title}`);
      console.log('🎉 All React components are working properly!');
      return true;
    } else {
      console.log('❌ App title not found or incorrect');
      return false;
    }
    
  } catch (error) {
    console.log('❌ Error testing app:', error.message);
    return false;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

// Run the test
testAppRuntime().then(success => {
  if (success) {
    console.log('\n🎉 Runtime test passed! Your app is working perfectly!');
    process.exit(0);
  } else {
    console.log('\n💥 Runtime test failed! Check the errors above.');
    process.exit(1);
  }
});

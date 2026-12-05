package com.ordernest.e2e;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.support.ui.WebDriverWait;

/** Every browser test: the throwaway setup is running, and a fresh Chrome opens for each test. */
abstract class BrowserTest {

    protected WebDriver browser;
    protected WebDriverWait wait;

    @BeforeAll
    static void setup() {
        Environment.get();
    }

    @BeforeEach
    void openBrowser() {
        ChromeOptions options = new ChromeOptions();
        // no window on screen. Same on a developer computer and on GitHub.
        options.addArguments("--headless=new", "--window-size=1280,900", "--no-sandbox", "--disable-dev-shm-usage",
                "--disable-gpu", "--lang=en-US");
        browser = new ChromeDriver(options);
        wait = new WebDriverWait(browser, Environment.WAIT);
    }

    @AfterEach
    void closeBrowser() {
        if (browser != null) {
            browser.quit();
        }
    }

    /** A page of the website, e.g. open("/shop"). */
    protected void open(String path) {
        browser.get(Environment.WEB + path);
    }
}

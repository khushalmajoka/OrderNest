package com.ordernest.e2e;

import java.time.Duration;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.openqa.selenium.By;
import org.openqa.selenium.TimeoutException;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.support.ui.ExpectedConditions;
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

    /** Logs in, then opens the Orders page (where the orders list is), ready for the test. */
    protected void logIn(String identifier, String password) {
        open("/shop");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("login-identifier"))).sendKeys(identifier);
        browser.findElement(By.id("login-password")).sendKeys(password);
        browser.findElement(By.cssSelector("button[type=submit]")).click();
        wait.until(ExpectedConditions.urlContains("/shop/dashboard"));
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Dashboard']")));
        dismissWhatsNew();
        open("/shop/orders");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Orders']")));
    }

    /** A new account sees the "What's new" window first: tick "read" and continue, like a person would. */
    private void dismissWhatsNew() {
        By window = By.cssSelector("[aria-labelledby='whats-new-title']");
        try {
            new WebDriverWait(browser, Duration.ofSeconds(4)).until(ExpectedConditions.visibilityOfElementLocated(window));
        } catch (TimeoutException none) {
            return;
        }
        browser.findElement(By.cssSelector("[aria-labelledby='whats-new-title'] input[type=checkbox]")).click();
        browser.findElement(By.xpath("//div[@aria-labelledby='whats-new-title']//button[normalize-space()='Continue']")).click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(window));
    }

    /** A button by its visible words. */
    protected WebElement button(String words) {
        return wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//button[normalize-space()='" + words + "' or @aria-label='" + words + "']")));
    }

    /** Waits until this text is somewhere on the page. */
    protected void waitForText(String text) {
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.tagName("body"), text));
    }

    /** A page of the website, e.g. open("/shop"). */
    protected void open(String path) {
        browser.get(Environment.WEB + path);
    }
}

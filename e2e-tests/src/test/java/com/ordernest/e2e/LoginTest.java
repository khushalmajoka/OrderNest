package com.ordernest.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** Flow 1: the shop owner logs in and sees the orders dashboard. */
class LoginTest extends BrowserTest {

    @Test
    void ownerLogsInAndSeesTheDashboard() {
        Api.Owner owner = Api.newShopOwner("login" + System.currentTimeMillis());

        open("/shop");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("login-identifier"))).sendKeys(owner.email());
        browser.findElement(By.id("login-password")).sendKeys(owner.password());
        browser.findElement(By.cssSelector("button[type=submit]")).click();

        wait.until(ExpectedConditions.urlContains("/shop/dashboard"));
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Orders Dashboard']")));
        assertThat(browser.getPageSource()).contains(owner.shopName());
    }

    @Test
    void wrongPasswordStaysOnTheLoginPage() {
        Api.Owner owner = Api.newShopOwner("wrong" + System.currentTimeMillis());

        open("/shop");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("login-identifier"))).sendKeys(owner.email());
        browser.findElement(By.id("login-password")).sendKeys("not-the-password");
        browser.findElement(By.cssSelector("button[type=submit]")).click();

        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[role=status]")));
        assertThat(browser.getCurrentUrl()).endsWith("/shop");
    }
}

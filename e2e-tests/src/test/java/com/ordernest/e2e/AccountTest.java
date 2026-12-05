package com.ordernest.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** The My account page: the owner and a staff member each see their own details. */
class AccountTest extends BrowserTest {

    @Test
    void ownerAndStaffSeeTheirOwnAccountPage() {
        Api.Owner owner = Api.newShopOwner("acct" + System.currentTimeMillis());
        String token = Api.tokenOf(owner);
        String username = "acct-helper" + System.currentTimeMillis();
        Api.createStaff(token, username, "{\"createOrders\":true}");
        Api.createOrder(token, "Account Vase", "Mira Rao", "9811122233", 700, 100);

        logIn(owner.email(), owner.password());
        open("/shop/account");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='My account']")));
        waitForText("Owner (admin)");
        waitForText(owner.email());
        waitForText("You can do everything");

        browser.get(Environment.WEB + "/shop");
        ((JavascriptExecutor) browser).executeScript("window.localStorage.clear();");
        logIn(username, "Passw0rd!x1");
        open("/shop/account");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='My account']")));
        waitForText("Staff");
        String page = browser.getPageSource();
        assertThat(page).contains("Create orders<span class=\"sr-only\">: yes</span>")
                .contains("See amounts (Total, Advance, Balance)<span class=\"sr-only\">: no</span>");
    }
}

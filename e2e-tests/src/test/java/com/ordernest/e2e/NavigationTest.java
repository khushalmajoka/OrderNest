package com.ordernest.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** The top bar: daily pages, a Manage menu for the owner, and the person menu. */
class NavigationTest extends BrowserTest {

    @Test
    void ownerUsesTheManageAndPersonMenusAndStaffHasNoManageMenu() {
        Api.Owner owner = Api.newShopOwner("nav" + System.currentTimeMillis());
        String username = "nav-helper" + System.currentTimeMillis();
        Api.createStaff(Api.tokenOf(owner), username, "{\"createOrders\":true}");

        logIn(owner.email(), owner.password());
        // the Manage menu holds Staff, Visitors and Activity
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//nav//button[@aria-haspopup='menu'][contains(., 'Manage')]"))).click();
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//a[@role='menuitem'][normalize-space()='Staff']"))).click();
        wait.until(ExpectedConditions.urlContains("/shop/staff"));
        // the address changes before the new page is drawn: wait for the page itself,
        // or the menu button found next may be the old page's
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//main//h1[contains(., 'Staff')]")));

        // the person menu holds My account, Settings, Help and Log out
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//nav//button[@aria-haspopup='menu'][.//*[normalize-space()='Test Owner']]"))).click();
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//a[@role='menuitem'][normalize-space()='My account']"))).click();
        wait.until(ExpectedConditions.urlContains("/shop/account"));

        // a staff member has the person menu, but no Manage menu
        browser.get(Environment.WEB + "/shop");
        ((JavascriptExecutor) browser).executeScript("window.localStorage.clear();");
        logIn(username, "Passw0rd!x1");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//nav//button[@aria-haspopup='menu']")));
        assertThat(browser.findElements(By.xpath("//nav//button[@aria-haspopup='menu'][contains(., 'Manage')]"))).isEmpty();
    }
}

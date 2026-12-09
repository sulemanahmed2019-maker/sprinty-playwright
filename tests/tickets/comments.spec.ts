import { test, expect } from '../../utils/fixtures';

// Comments in the ticket panel's Activity section.
test.describe('Comments', () => {
  test.beforeEach(async ({ api, owner, project, openBoard, board }) => {
    await api.createTicket(owner, project, 'Discuss this');
    await openBoard();
    await board.openTicket('Discuss this');
  });

  test('add a comment; it counts in the Comments tab and survives a reload', async ({ panel, page, board, project }) => {
    await panel.addComment('Reproduced on Chrome 131.');
    await expect(panel.activity.getByRole('tab', { name: 'Comments 1' })).toBeVisible();
    await page.reload();
    await board.expectLoaded(project.name);
    await expect(panel.comment('Reproduced on Chrome 131.')).toBeVisible();
  });

  test('several comments are listed newest first by default', async ({ panel }) => {
    await panel.addComment('First comment');
    await panel.addComment('Second comment');
    await expect(panel.comments().first()).toContainText('Second comment');
    await expect(panel.comments().last()).toContainText('First comment');
  });

  test('the Comments tab hides history entries', async ({ panel }) => {
    await panel.addComment('Only comments please');
    await panel.showActivityTab('Comments');
    await expect(panel.activity.getByText(/created this ticket/)).toBeHidden();
    await expect(panel.comment('Only comments please')).toBeVisible();
  });

  test('an empty comment cannot be posted', async ({ panel }) => {
    await panel.openCommentBox();
    const button = panel.commentButton();
    // Either the button is disabled, or clicking it posts nothing
    if (await button.isEnabled()) await button.click();
    await expect(panel.comments()).toHaveCount(0);
  });

  test('a comment of only spaces cannot be posted', async ({ panel }) => {
    const box = await panel.openCommentBox();
    await box.fill('     ');
    const button = panel.commentButton();
    if (await button.isEnabled()) await button.click();
    await expect(panel.comments()).toHaveCount(0);
  });

  test('HTML in a comment is shown as text, never run', async ({ panel, page }) => {
    let alerted = false;
    page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });
    await panel.addComment('<img src=x onerror=alert(1)> <script>alert(2)</script>');
    await expect(panel.comment('onerror=alert(1)')).toBeVisible();
    expect(alerted).toBe(false);
  });

  test('a long comment (2,000 characters) is kept whole', async ({ panel }) => {
    const long = 'Long comment. '.repeat(143).trim(); // ~2,000 characters
    await panel.addComment(long);
    await expect(panel.comment('Long comment.')).toContainText(long.slice(-40));
  });

  test('edit your own comment', async ({ panel }) => {
    await panel.addComment('Typo in this coment');
    await panel.editComment('Typo in this coment', 'Typo in this comment, fixed');
    await expect(panel.comment('Typo in this coment')).toHaveCount(0);
  });

  test('delete your own comment', async ({ panel }) => {
    await panel.addComment('Delete me');
    await panel.deleteComment('Delete me');
    await expect(panel.comments()).toHaveCount(0);
  });
});

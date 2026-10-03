-- Highlight yanks.
vim.api.nvim_create_autocmd("TextYankPost", {
    desc = "Highlight when yanking (copying) text",
    group = vim.api.nvim_create_augroup("sethlopez-highlight-yanks", { clear = true }),
    callback = function()
        vim.hl.on_yank()
    end,
})

-- Restore the cursor position.
vim.api.nvim_create_autocmd("BufReadPost", {
    desc = "Restore the cursor to its last position",
    group = vim.api.nvim_create_augroup("sethlopez-restore-cursor", { clear = true }),
    callback = function(event)
        -- This runs before filetype detection, so 'filetype' is not set yet.
        local ft = vim.filetype.match({ buf = event.buf })
        if ft == "gitcommit" or ft == "gitrebase" then
            return
        end
        local mark = vim.api.nvim_buf_get_mark(event.buf, '"')
        if mark[1] > 0 and mark[1] <= vim.api.nvim_buf_line_count(event.buf) then
            pcall(vim.api.nvim_win_set_cursor, 0, mark)
        end
    end,
})

-- Reload files changed outside Neovim. Focus events already check, but programs in a
-- terminal buffer (such as Claude Code) edit files without a focus change.
vim.api.nvim_create_autocmd({ "BufEnter", "TermLeave", "TermClose" }, {
    desc = "Check for files changed outside Neovim",
    group = vim.api.nvim_create_augroup("sethlopez-checktime", { clear = true }),
    callback = function()
        -- :checktime is not allowed in the command-line window.
        if vim.fn.getcmdwintype() == "" then
            vim.cmd.checktime()
        end
    end,
})

-- Create missing directories on write. Plugin buffers such as oil:// write through
-- BufWriteCmd and never reach this event.
vim.api.nvim_create_autocmd("BufWritePre", {
    desc = "Create missing parent directories",
    group = vim.api.nvim_create_augroup("sethlopez-mkdir", { clear = true }),
    callback = function(event)
        local file = vim.uv.fs_realpath(event.match) or event.match
        vim.fn.mkdir(vim.fn.fnamemodify(file, ":p:h"), "p")
    end,
})

-- Equalize splits when the terminal resizes. :tabdo is not allowed in the command-line
-- window, so run in each tab's current window instead.
vim.api.nvim_create_autocmd("VimResized", {
    desc = "Equalize splits in every tab",
    group = vim.api.nvim_create_augroup("sethlopez-equalize", { clear = true }),
    callback = function()
        for _, tab in ipairs(vim.api.nvim_list_tabpages()) do
            vim.api.nvim_win_call(vim.api.nvim_tabpage_get_win(tab), function()
                vim.cmd("wincmd =")
            end)
        end
    end,
})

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

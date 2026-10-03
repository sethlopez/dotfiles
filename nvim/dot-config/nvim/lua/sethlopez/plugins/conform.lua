-- https://github.com/stevearc/conform.nvim
return {
    "stevearc/conform.nvim",
    event = { "BufWritePre" },
    cmd = { "ConformInfo" },
    init = function()
        -- https://github.com/stevearc/conform.nvim/blob/master/doc/recipes.md
        vim.api.nvim_create_user_command("FormatDisable", function(args)
            if args.bang then
                vim.b.disable_autoformat = true
            else
                vim.g.disable_autoformat = true
            end
        end, { desc = "Disable format on save (! for the current buffer only)", bang = true })
        vim.api.nvim_create_user_command("FormatEnable", function()
            vim.b.disable_autoformat = false
            vim.g.disable_autoformat = false
        end, { desc = "Enable format on save" })
    end,
    keys = {
        {
            "<leader>cf",
            function()
                require("conform").format({ async = true, lsp_format = "fallback" })
            end,
            mode = { "n", "x" },
            desc = "Format Buffer or Selection",
        },
        {
            "<leader>uf",
            function()
                vim.g.disable_autoformat = not vim.g.disable_autoformat
                local state = vim.g.disable_autoformat and "disabled" or "enabled"
                vim.notify("Format on save " .. state .. " (global)")
            end,
            desc = "Toggle Format on Save (Global)",
        },
    },
    opts = {
        notify_on_error = true,
        notify_no_formatters = true,
        format_on_save = function(bufnr)
            if vim.g.disable_autoformat or vim.b[bufnr].disable_autoformat then
                return
            end
            return { timeout_ms = 500, lsp_format = "fallback" }
        end,
        formatters_by_ft = {
            go = { "gofmt" },
            lua = { "stylua" },
            sh = { "shfmt" },
        },
        formatters = {
            shfmt = {
                -- Resolve symlinks (such as ~/bin/dot) so shfmt finds the repository's
                -- .editorconfig.
                args = function(_, ctx)
                    local real = vim.uv.fs_realpath(ctx.filename) or ctx.filename
                    local args = { "-filename", real }
                    local editorconfig = vim.fs.find(".editorconfig", { path = vim.fs.dirname(real), upward = true })[1]
                    if not editorconfig and vim.bo[ctx.buf].expandtab then
                        vim.list_extend(args, { "-i", ctx.shiftwidth })
                    end
                    return args
                end,
            },
        },
    },
}

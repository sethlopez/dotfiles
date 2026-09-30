-- https://github.com/stevearc/conform.nvim
return {
    "stevearc/conform.nvim",
    event = { "BufWritePre" },
    cmd = { "ConformInfo" },
    keys = {
        {
            "<leader>F",
            function()
                require("conform").format({ async = true, lsp_format = "fallback" })
            end,
            mode = { "n", "x" },
            desc = "[F]ormat Buffer or Selection",
        },
    },
    opts = {
        notify_on_error = true,
        notify_no_formatters = true,
        format_on_save = {
            timeout_ms = 500,
            lsp_format = "fallback",
        },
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

-- This configuration is largely taken from kickstart.nvim.
-- https://github.com/nvim-lua/kickstart.nvim
return {
    -- https://github.com/neovim/nvim-lspconfig
    "neovim/nvim-lspconfig",
    event = { "BufReadPre", "BufNewFile" },
    dependencies = {
        -- https://github.com/mason-org/mason.nvim
        { "mason-org/mason.nvim", opts = {} },
        -- https://github.com/mason-org/mason-lspconfig.nvim
        "mason-org/mason-lspconfig.nvim",
        -- https://github.com/WhoIsSethDaniel/mason-tool-installer.nvim
        "WhoIsSethDaniel/mason-tool-installer.nvim",
        -- https://github.com/Saghen/blink.cmp
        "saghen/blink.cmp",
    },
    config = function()
        vim.api.nvim_create_autocmd("LspAttach", {
            group = vim.api.nvim_create_augroup("sethlopez-lsp-attach", { clear = true }),
            callback = function(event)
                -- Set up keymappings.
                local map = function(mode, keys, func, desc)
                    local opts = { desc = desc, buffer = event.buf }
                    vim.keymap.set(mode, keys, func, opts)
                end

                local client = vim.lsp.get_client_by_id(event.data.client_id)

                -- Navigation pickers. The gr* and gO keys override Neovim's defaults, and gd/gD
                -- override the built-in declaration jumps, only where the server supports them.
                -- grn (rename) and gra (code action) stay built in.
                local pickers = {
                    { "gd", "textDocument_definition", "lsp_definitions", "Go to Definition" },
                    { "gD", "textDocument_declaration", "lsp_declarations", "Go to Declaration" },
                    { "grr", "textDocument_references", "lsp_references", "References" },
                    { "gri", "textDocument_implementation", "lsp_implementations", "Implementations" },
                    { "grt", "textDocument_typeDefinition", "lsp_type_definitions", "Type Definitions" },
                    { "gO", "textDocument_documentSymbol", "lsp_symbols", "Document Symbols" },
                }
                for _, picker in ipairs(pickers) do
                    local keys, method, source, desc = unpack(picker)
                    if client and client:supports_method(vim.lsp.protocol.Methods[method], event.buf) then
                        map("n", keys, function()
                            require("snacks").picker[source]({ layout = { preset = "sethlopez-default" } })
                        end, desc)
                    end
                end

                map("n", "<leader>ss", function()
                    require("snacks").picker.lsp_symbols({ layout = { preset = "sethlopez-default" } })
                end, "Search Symbols")
                map("n", "<leader>sS", function()
                    require("snacks").picker.lsp_workspace_symbols({ layout = { preset = "sethlopez-default" } })
                end, "Search Workspace Symbols")

                -- Jump between references. snacks.words highlights them. These replace the
                -- section motions only in buffers whose server supports highlights.
                local isHighlightSupported = client
                    and client:supports_method(vim.lsp.protocol.Methods.textDocument_documentHighlight, event.buf)
                if isHighlightSupported then
                    map("n", "]]", function()
                        Snacks.words.jump(vim.v.count1)
                    end, "Next Reference")
                    map("n", "[[", function()
                        Snacks.words.jump(-vim.v.count1)
                    end, "Prev Reference")
                end

                -- Set up inlay hints.
                local isInlayHintsSupported = client
                    and client:supports_method(vim.lsp.protocol.Methods.textDocument_inlayHint, event.buf)
                if isInlayHintsSupported then
                    map("n", "<leader>uh", function()
                        vim.lsp.inlay_hint.enable(not vim.lsp.inlay_hint.is_enabled({ bufnr = event.buf }))
                    end, "Toggle Inlay Hints")
                end

                require("sethlopez.folds").update(event.buf)
            end,
        })

        -- Fall back to treesitter folds when a server stops.
        vim.api.nvim_create_autocmd("LspDetach", {
            group = vim.api.nvim_create_augroup("sethlopez-lsp-detach", { clear = true }),
            callback = function(event)
                require("sethlopez.folds").update(event.buf, event.data.client_id)
            end,
        })

        -- Set up diagnostics UI.
        -- See :help vim.diagnostic.Opts
        local jump_ns = vim.api.nvim_create_namespace("sethlopez-diagnostic-jump")
        local jump_group = vim.api.nvim_create_augroup("sethlopez-diagnostic-jump", { clear = true })
        vim.diagnostic.config({
            jump = {
                -- Show the full message below the line until the cursor moves. A separate
                -- namespace keeps the server's diagnostics displayed.
                on_jump = function(diagnostic, bufnr)
                    if not diagnostic then
                        return
                    end
                    vim.diagnostic.show(jump_ns, bufnr, { diagnostic }, {
                        virtual_lines = true,
                        virtual_text = false,
                        signs = false,
                        underline = false,
                    })
                    vim.api.nvim_clear_autocmds({ group = jump_group })
                    vim.api.nvim_create_autocmd({ "CursorMoved", "InsertEnter", "BufLeave" }, {
                        group = jump_group,
                        buffer = bufnr,
                        once = true,
                        callback = function()
                            vim.diagnostic.hide(jump_ns, bufnr)
                        end,
                    })
                end,
            },
            severity_sort = true,
            float = { source = "if_many" },
            underline = { severity = vim.diagnostic.severity.ERROR },
            signs = vim.g.have_nerd_font and {
                text = {
                    [vim.diagnostic.severity.ERROR] = "E ",
                    [vim.diagnostic.severity.WARN] = "W ",
                    [vim.diagnostic.severity.INFO] = "I ",
                    [vim.diagnostic.severity.HINT] = "H ",
                },
            } or {},
            virtual_text = {
                source = "if_many",
                spacing = 2,
            },
        })

        -- Set up mason to install language servers.
        local servers = {
            harper_ls = {
                filetypes = { "markdown", "gitcommit" },
            },
            just = {},
            kotlin_lsp = {},
            lua_ls = {},
            marksman = {},
            rust_analyzer = {},
            zls = {},
        }
        local ensure_installed = vim.tbl_keys(servers or {})
        vim.list_extend(ensure_installed, {
            "shfmt",
            "stylua",
        })

        require("mason-tool-installer").setup({ ensure_installed = ensure_installed })
        -- mason-tool-installer checks on VimEnter, which has passed when this
        -- plugin loads after startup.
        if vim.v.vim_did_enter == 1 then
            require("mason-tool-installer").run_on_start()
        end

        -- Override the nvim-lspconfig defaults. blink.cmp sets the completion
        -- capabilities for every server when it loads.
        for server_name, server in pairs(servers) do
            if next(server) ~= nil then
                vim.lsp.config(server_name, server)
            end
        end

        -- Enable every installed server. The stylua language server fails to
        -- start; conform.nvim runs stylua instead.
        local exclude = { "stylua" }
        -- These servers error on every buffer when their toolchain is missing.
        local toolchains = { rust_analyzer = "rustc" }
        for server_name, command in pairs(toolchains) do
            if vim.fn.executable(command) == 0 then
                table.insert(exclude, server_name)
            end
        end
        require("mason-lspconfig").setup({
            automatic_enable = {
                exclude = exclude,
            },
        })
    end,
}

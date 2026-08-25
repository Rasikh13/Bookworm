import React, { useState } from "react";
import { Award, DollarSign } from "lucide-react";

import { useFetch } from "../../hooks/useFetch";

import { getAllBeneficiaries } from "../../services/beneficiary.service";
import {
  getRoyaltyHistory,
  getRoyaltySummary,
} from "../../services/royalty.service";

import { Table, Column } from "../../components/ui/Table";
import { Pagination } from "../../components/ui/Pagination";

export const RoyaltiesPage: React.FC = () => {
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] =
    useState<number | null>(null);

  const [page, setPage] = useState(0);

  /*
   * ============================================================
   * LOAD BENEFICIARIES
   * ============================================================
   */

  const { data: beneficiaries } = useFetch(
    async () => {
      const list = await getAllBeneficiaries(true);

      if (list.length > 0 && selectedBeneficiaryId === null) {
        setSelectedBeneficiaryId(list[0].beneficiaryId);
      }

      return list;
    },
    []
  );

  /*
   * ============================================================
   * LOAD ROYALTY SUMMARY
   * ============================================================
   */

  const { data: summary } = useFetch(
    () => {
      if (selectedBeneficiaryId === null) {
        return Promise.resolve(null);
      }

      return getRoyaltySummary(selectedBeneficiaryId);
    },
    [selectedBeneficiaryId]
  );

  /*
   * ============================================================
   * LOAD ROYALTY HISTORY
   * ============================================================
   */

  const {
    data: historyData,
    isLoading,
  } = useFetch(
    () => {
      if (selectedBeneficiaryId === null) {
        return Promise.resolve(null);
      }

      return getRoyaltyHistory(
        selectedBeneficiaryId,
        page,
        10
      );
    },
    [selectedBeneficiaryId, page]
  );

  /*
   * ============================================================
   * TABLE COLUMNS
   * ============================================================
   */

  const columns: Column[] = [
    {
      key: "royaltyLedgerId",
      header: "Ledger ID",
      render: (r) => `#${r.royaltyLedgerId}`,
    },

    {
      key: "productTitle",
      header: "Product Title",
      render: (r) => r.productTitle || "—",
    },

    {
      key: "amount",
      header: "Earned Royalty",
      render: (r) =>
        `₹${Number(r.amount || 0).toLocaleString("en-IN")}`,
    },

    {
      key: "percentage",
      header: "Split %",
      render: (r) =>
        `${Number(r.percentage || 0).toLocaleString("en-IN")}%`,
    },

    {
      key: "createdAt",
      header: "Date",
      render: (r) =>
        r.createdAt
          ? new Date(r.createdAt).toLocaleString("en-IN")
          : "—",
    },
  ];

  /*
   * ============================================================
   * PAGE
   * ============================================================
   */

  return (
    <div className="space-y-6">

      {/* ========================================================
          PAGE HEADER
          ======================================================== */}

      <div>
        <div className="flex items-center gap-3">

          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/10">
            <Award className="h-6 w-6 text-amber-400" />
          </div>

          <div>
            <h1 className="text-3xl font-serif font-bold text-white">
              Royalty Ledger
            </h1>

            <p className="mt-1 text-sm text-slate-400">
              Track author & copyright stakeholder royalty earnings
            </p>
          </div>

        </div>
      </div>


      {/* ========================================================
          BENEFICIARIES
          ======================================================== */}

      <div>

        <div className="mb-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
            Beneficiaries
          </h2>
        </div>


        {beneficiaries && beneficiaries.length > 0 ? (

          <div className="flex gap-2 overflow-x-auto pb-2">

            {beneficiaries.map((beneficiary) => (

              <button
                key={beneficiary.beneficiaryId}
                type="button"
                onClick={() => {
                  setSelectedBeneficiaryId(
                    beneficiary.beneficiaryId
                  );

                  setPage(0);
                }}
                className={`
                  whitespace-nowrap
                  rounded-xl
                  px-4
                  py-2
                  text-xs
                  font-semibold
                  transition-colors
                  ${
                    selectedBeneficiaryId ===
                    beneficiary.beneficiaryId
                      ? "bg-amber-500 font-bold text-slate-950"
                      : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }
                `}
              >

                {beneficiary.name}

              </button>

            ))}

          </div>

        ) : (

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
            No beneficiaries found.
          </div>

        )}

      </div>


      {/* ========================================================
          SUMMARY CARDS
          ======================================================== */}

      {summary && (

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">


          {/* TOTAL ROYALTY */}

          <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6">

            <div className="flex items-center justify-between">

              <div>

                <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Total Royalty Earned
                </span>

                <p className="mt-2 text-3xl font-serif font-bold text-amber-400">
                  ₹
                  {Number(
                    summary.totalEarned || 0
                  ).toLocaleString("en-IN")}
                </p>

              </div>


              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/10">

                <DollarSign className="h-6 w-6 text-amber-400" />

              </div>

            </div>

          </div>


          {/* TRANSACTIONS */}

          <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6">

            <div className="flex items-center justify-between">

              <div>

                <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Transactions
                </span>

                <p className="mt-2 text-3xl font-serif font-bold text-white">
                  {summary.transactionCount || 0}
                </p>

              </div>


              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-800">

                <Award className="h-6 w-6 text-slate-300" />

              </div>

            </div>

          </div>

        </div>

      )}


      {/* ========================================================
          ROYALTY HISTORY
          ======================================================== */}

      <div>

        <div className="mb-4">

          <h2 className="text-xl font-serif font-bold text-white">
            Royalty History
          </h2>

          <p className="mt-1 text-sm text-slate-400">
            Detailed royalty earnings for the selected beneficiary.
          </p>

        </div>


        <Table
          columns={columns}
          data={historyData?.content || []}
          keyExtractor={(r) => r.royaltyLedgerId}
          isLoading={isLoading}
          emptyMessage="No royalty records for selected beneficiary."
        />

      </div>


      {/* ========================================================
          PAGINATION
          ======================================================== */}

      {historyData && (

        <Pagination
          currentPage={page}
          totalPages={historyData.totalPages || 0}
          totalElements={historyData.totalElements || 0}
          onPageChange={(newPage) => {
            setPage(newPage);
          }}
        />

      )}

    </div>
  );
};


export default RoyaltiesPage;
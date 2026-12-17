import { useMemo } from "react";
import { listScopedBranches } from "../inventory/inventory-api";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { inBranchScope } from "../shared/operations-api";
import { listPromotions, promotionError } from "./promotions-api";

export function usePromotionData() {
    const campaigns = useInventoryQuery(listPromotions, promotionError, true);
    const locations = useInventoryQuery(listScopedBranches);
    const branches = useMemo(() => (locations.data ?? []).filter(branch => inBranchScope(branch.id)), [locations.data]);
    const branchIds = useMemo(() => branches.map(branch => branch.id), [branches]);
    const dataError = campaigns.error || locations.error;
    function retryFailed() {
        if (campaigns.error) campaigns.reload();
        if (locations.error) locations.reload();
    }
    return { campaigns, locations, branches, branchIds, dataError, retryFailed };
}
